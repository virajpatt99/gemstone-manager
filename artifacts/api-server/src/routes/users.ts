import { Router } from "express";
import bcrypt from "bcryptjs";
import path from "path";
import fs from "fs";
import multer from "multer";
import { db, usersTable, customersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { requireManagement, requireRole, type SessionUser, type UserRole } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { invalidateUserSessions, shouldInvalidateSessionsForUserUpdate } from "../lib/sessionAuth";
import { linkCustomerToUser } from "../lib/customerAccess";
import { resolveUploadClientError } from "../lib/safeErrors";
import { checkOwnerPinResetAllowed, recordOwnerPinResetAttempt } from "../lib/loginRateLimit";
import {
  assertStorageAvailableForUpload,
  deleteFromStorage,
  downloadFromStorage,
  getBucketSpec,
  isProductionEnvironment,
  isSupabaseStorageConfigured,
  uploadToStorage,
} from "../lib/storageService";
import { formatSupabaseStorageRef, isLegacyLocalUploadUrl, parseSupabaseStorageRef, STORAGE_BUCKETS } from "../lib/storageRefs";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

function assertStaffDeletionAllowed(actor: SessionUser, targetRole: UserRole): string | null {
  if (targetRole === "owner") return "Cannot delete the owner account";
  if (actor.role === "manager") {
    if (targetRole !== "worker") return "Managers can only remove worker accounts";
  }
  return null;
}

router.get("/users", requireManagement, async (req, res) => {
  try {
    const includeArchived = String(req.query.includeArchived ?? "") === "1";
    const archivedOnly = String(req.query.archivedOnly ?? "") === "1";
    const where = archivedOnly
      ? sql`WHERE status = 'archived'`
      : includeArchived
        ? sql``
        : sql`WHERE status IS DISTINCT FROM 'archived'`;
    const users = await db.execute(sql`
      SELECT id, name, mobile, role, avatar_url, email, address, notes, joining_date, status, archived_at, created_at
      FROM users
      ${where}
      ORDER BY created_at
    `);
    res.json(users.rows);
  } catch (err) {
    logger.error({ err }, "List users error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/users", requireRole("owner"), async (req, res) => {
  try {
    const { name, mobile, pin, role, email, address, notes, joining_date, customerId } = req.body;
    const assignedRole = role ?? "worker";
    if (!["worker", "manager", "customer"].includes(assignedRole)) {
      res.status(400).json({ error: "Only worker, manager, or customer accounts can be created here" });
      return;
    }

    const parsedCustomerId = customerId != null ? parseInt(String(customerId), 10) : null;
    if (assignedRole === "customer") {
      if (!parsedCustomerId || Number.isNaN(parsedCustomerId)) {
        res.status(400).json({ error: "customerId is required when creating a customer login account" });
        return;
      }
      const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, parsedCustomerId));
      if (!customer) {
        res.status(404).json({ error: "Customer record not found" });
        return;
      }
      if (customer.userId != null) {
        res.status(409).json({ error: "Customer record already has a linked login account" });
        return;
      }
    } else if (parsedCustomerId != null) {
      res.status(400).json({ error: "customerId can only be used when role is customer" });
      return;
    }

    const pinHash = await bcrypt.hash(pin, 10);
    const result = await db.execute(sql`
      INSERT INTO users (name, mobile, pin_hash, role, email, address, notes, joining_date)
      VALUES (${name}, ${mobile}, ${pinHash}, ${assignedRole}, ${email ?? null}, ${address ?? null}, ${notes ?? null}, ${joining_date ?? null})
      RETURNING id, name, mobile, role, email, status
    `);
    const created = result.rows[0] as { id: number; name: string; mobile: string; role: string; email: string | null; status: string };

    if (assignedRole === "customer" && parsedCustomerId) {
      const linked = await linkCustomerToUser(parsedCustomerId, created.id);
      if (!linked) {
        await db.delete(usersTable).where(eq(usersTable.id, created.id));
        res.status(409).json({ error: "Failed to link customer record (may already be linked)" });
        return;
      }
    }

    res.status(201).json({ ...created, customerId: assignedRole === "customer" ? parsedCustomerId : undefined });
  } catch (err) {
    logger.error({ err }, "Create user error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/users/:id", requireRole("owner"), async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const { name, mobile, pin, role, email, address, notes, joining_date, status } = req.body;
    const updates: Partial<typeof usersTable.$inferInsert> = {};
    if (name !== undefined) updates.name = name;
    if (mobile !== undefined) updates.mobile = mobile;
    if (email !== undefined) updates.email = email || null;
    if (address !== undefined) updates.address = address || null;
    if (notes !== undefined) updates.notes = notes || null;
    if (joining_date !== undefined) updates.joiningDate = joining_date || null;
    if (status !== undefined) updates.status = status;
    const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
    if (!target) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (target.role === "owner" && role !== undefined && role !== "owner") {
      res.status(400).json({ error: "Cannot change the owner role" });
      return;
    }
    if (role !== undefined) {
      if (role === "owner") {
        res.status(400).json({ error: "Cannot assign owner role" });
        return;
      }
      if (!["worker", "manager", "customer"].includes(role)) {
        res.status(400).json({ error: "Invalid role" });
        return;
      }
      updates.role = role;
    }
    if (pin) {
      const ownerId = req.session.user!.id;
      const resetRate = checkOwnerPinResetAllowed(ownerId);
      if (!resetRate.allowed) {
        res.status(429).json({
          error: "Too many attempts. Try again later.",
          retryAfterSec: resetRate.retryAfterSec,
        });
        return;
      }
      recordOwnerPinResetAttempt(ownerId);
      updates.pinHash = await bcrypt.hash(pin, 10);
    }
    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "Nothing to update" });
      return;
    }

    const mustInvalidate = shouldInvalidateSessionsForUserUpdate(target, updates);

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(usersTable)
        .set(updates)
        .where(eq(usersTable.id, id))
        .returning();
      if (!row) return null;
      if (mustInvalidate) {
        await invalidateUserSessions(tx, id);
      }
      return row;
    });

    if (!updated) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json({
      id: updated.id,
      name: updated.name,
      mobile: updated.mobile,
      role: updated.role,
      email: updated.email,
      address: updated.address,
      notes: updated.notes,
      joining_date: updated.joiningDate,
      status: updated.status,
    });
  } catch (err) {
    logger.error({ err }, "Update user error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/users/:id", requireManagement, async (req, res) => {
  try {
    const actor = req.session.user;
    if (!actor) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    const id = parseInt(req.params.id as string);
    if (id === actor.id) {
      res.status(400).json({ error: "Cannot delete your own account" });
      return;
    }
    const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
    if (!target) { res.status(404).json({ error: "Not found" }); return; }
    if (target.status === "archived") {
      res.status(400).json({ error: "Staff member is already archived" });
      return;
    }
    const deny = assertStaffDeletionAllowed(actor, target.role as UserRole);
    if (deny) { res.status(400).json({ error: deny }); return; }
    // Soft-delete / archive: keep the user row and attendance history; block login.
    await db.transaction(async (tx) => {
      await invalidateUserSessions(tx, id);
      await tx
        .update(usersTable)
        .set({ status: "archived", archivedAt: new Date() })
        .where(eq(usersTable.id, id));
    });
    res.json({ success: true, archived: true });
  } catch (err) {
    logger.error({ err }, "Delete user error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/users/:id/documents", requireRole("owner"), async (req, res) => {
  try {
    const userId = parseInt(req.params.id as string);
    const result = await db.execute(sql`
      SELECT id, user_id, doc_type, doc_name, storage_path, uploaded_at
      FROM staff_documents WHERE user_id = ${userId} ORDER BY uploaded_at DESC
    `);
    res.json(
      (result.rows as Array<Record<string, unknown>>).map((row) => ({
        ...row,
        fileUrl: `/api/users/${userId}/documents/${row.id}/file`,
      })),
    );
  } catch (err) {
    logger.error({ err }, "List staff docs error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/users/:id/documents", requireRole("owner"), upload.single("file"), async (req, res) => {
  try {
    const userId = parseInt(req.params.id as string);
    if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }

    assertStorageAvailableForUpload();
    const spec = getBucketSpec("staffDocuments");
    if (req.file.size > spec.maxBytes) {
      res.status(400).json({ error: `File exceeds maximum size of ${Math.round(spec.maxBytes / 1024 / 1024)} MB` });
      return;
    }

    const uploaded = await uploadToStorage(
      "staffDocuments",
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      `staff/${userId}`,
    );
    const docType = req.body.doc_type || "other";
    const storagePath = formatSupabaseStorageRef(uploaded.bucket, uploaded.objectPath);
    const result = await db.execute(sql`
      INSERT INTO staff_documents (user_id, doc_type, doc_name, storage_path)
      VALUES (${userId}, ${docType}, ${req.file.originalname}, ${storagePath})
      RETURNING id, doc_type, doc_name, storage_path, uploaded_at
    `);
    const row = result.rows[0] as Record<string, unknown>;
    res.json({ ...row, fileUrl: `/api/users/${userId}/documents/${row.id}/file` });
  } catch (err) {
    logger.error({ err }, "Upload staff doc error");
    const { status, error } = resolveUploadClientError(err, {
      storageUnconfiguredStatus: isProductionEnvironment() && !isSupabaseStorageConfigured() ? 503 : 400,
    });
    res.status(status).json({ error });
  }
});

router.get("/users/:id/documents/:docId/file", requireRole("owner"), async (req, res) => {
  try {
    const userId = parseInt(req.params.id as string, 10);
    const docId = parseInt(req.params.docId as string, 10);
    const result = await db.execute(sql`
      SELECT storage_path FROM staff_documents WHERE id = ${docId} AND user_id = ${userId} LIMIT 1
    `);
    const row = result.rows[0] as { storage_path?: string } | undefined;
    if (!row?.storage_path) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    if (isLegacyLocalUploadUrl(row.storage_path)) {
      const filename = row.storage_path.split("/").pop();
      const filePath = path.join(process.cwd(), "uploads", "staff-docs", filename ?? "");
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.sendFile(filePath);
      return;
    }

    const ref = parseSupabaseStorageRef(row.storage_path);
    if (!ref || ref.bucket !== STORAGE_BUCKETS.staffDocuments) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const file = await downloadFromStorage(ref.bucket, ref.objectPath);
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(file.buffer);
  } catch (err) {
    logger.error({ err }, "Download staff doc error");
    res.status(404).json({ error: "Not found" });
  }
});

router.delete("/users/:id/documents/:docId", requireRole("owner"), async (req, res) => {
  try {
    const userId = parseInt(req.params.id as string);
    const docId = parseInt(req.params.docId as string);
    const result = await db.execute(sql`
      DELETE FROM staff_documents WHERE id = ${docId} AND user_id = ${userId} RETURNING storage_path
    `);
    const row = result.rows[0] as { storage_path?: string } | undefined;
    const storagePath = row?.storage_path;
    if (storagePath) {
      const ref = parseSupabaseStorageRef(storagePath);
      if (ref) {
        await deleteFromStorage(ref.bucket, ref.objectPath).catch(() => undefined);
      }
    }
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Delete staff doc error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
