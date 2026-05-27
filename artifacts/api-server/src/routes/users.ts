import { Router } from "express";
import bcrypt from "bcryptjs";
import path from "path";
import fs from "fs";
import multer from "multer";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { requireRole } from "../middlewares/auth";
import { logger } from "../lib/logger";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

router.get("/users", requireRole("owner"), async (_req, res) => {
  try {
    const users = await db.execute(sql`
      SELECT id, name, mobile, role, avatar_url, email, address, notes, joining_date, status, created_at
      FROM users ORDER BY created_at
    `);
    res.json(users.rows);
  } catch (err) {
    logger.error({ err }, "List users error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/users", requireRole("owner"), async (req, res) => {
  try {
    const { name, mobile, pin, role, email, address, notes, joining_date } = req.body;
    const pinHash = await bcrypt.hash(pin, 10);
    const result = await db.execute(sql`
      INSERT INTO users (name, mobile, pin_hash, role, email, address, notes, joining_date)
      VALUES (${name}, ${mobile}, ${pinHash}, ${role ?? "worker"}, ${email ?? null}, ${address ?? null}, ${notes ?? null}, ${joining_date ?? null})
      RETURNING id, name, mobile, role, email, status
    `);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    logger.error({ err }, "Create user error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/users/:id", requireRole("owner"), async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const { name, mobile, pin, role, email, address, notes, joining_date, status } = req.body;
    const setParts: string[] = [];
    const vals: any[] = [];
    let idx = 1;
    if (name !== undefined)         { setParts.push(`name = $${idx++}`); vals.push(name); }
    if (mobile !== undefined)       { setParts.push(`mobile = $${idx++}`); vals.push(mobile); }
    if (email !== undefined)        { setParts.push(`email = $${idx++}`); vals.push(email || null); }
    if (address !== undefined)      { setParts.push(`address = $${idx++}`); vals.push(address || null); }
    if (notes !== undefined)        { setParts.push(`notes = $${idx++}`); vals.push(notes || null); }
    if (joining_date !== undefined) { setParts.push(`joining_date = $${idx++}`); vals.push(joining_date || null); }
    if (status !== undefined)       { setParts.push(`status = $${idx++}`); vals.push(status); }
    if (role !== undefined)         { setParts.push(`role = $${idx++}`); vals.push(role); }
    if (pin)                        { setParts.push(`pin_hash = $${idx++}`); vals.push(await bcrypt.hash(pin, 10)); }
    if (!setParts.length) { res.status(400).json({ error: "Nothing to update" }); return; }
    vals.push(id);
    const result = await db.execute(
      sql.raw(`UPDATE users SET ${setParts.join(", ")}, updated_at = NOW() WHERE id = $${idx} RETURNING id, name, mobile, role, email, address, notes, joining_date, status`, vals)
    );
    if (!result.rows[0]) { res.status(404).json({ error: "Not found" }); return; }
    res.json(result.rows[0]);
  } catch (err) {
    logger.error({ err }, "Update user error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/users/:id", requireRole("owner"), async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    await db.delete(usersTable).where(eq(usersTable.id, id));
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Delete user error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/users/:id/documents", requireRole("owner"), async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const result = await db.execute(sql`
      SELECT id, user_id, doc_type, doc_name, storage_path, uploaded_at
      FROM staff_documents WHERE user_id = ${userId} ORDER BY uploaded_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    logger.error({ err }, "List staff docs error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/users/:id/documents", requireRole("owner"), upload.single("file"), async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }
    const docType = req.body.doc_type || "other";
    const ext = path.extname(req.file.originalname) || ".bin";
    const filename = `staff_${userId}_${Date.now()}${ext}`;
    const uploadsDir = path.join(process.cwd(), "uploads", "staff-docs");
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, filename), req.file.buffer);
    const storagePath = `/api/uploads/staff-docs/${filename}`;
    const result = await db.execute(sql`
      INSERT INTO staff_documents (user_id, doc_type, doc_name, storage_path)
      VALUES (${userId}, ${docType}, ${req.file.originalname}, ${storagePath})
      RETURNING id, doc_type, doc_name, storage_path, uploaded_at
    `);
    res.json(result.rows[0]);
  } catch (err) {
    logger.error({ err }, "Upload staff doc error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/users/:id/documents/:docId", requireRole("owner"), async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const docId = parseInt(req.params.docId);
    const result = await db.execute(sql`
      DELETE FROM staff_documents WHERE id = ${docId} AND user_id = ${userId} RETURNING storage_path
    `);
    const row = result.rows[0] as any;
    if (row?.storage_path?.startsWith("/api/uploads/")) {
      const filePath = path.join(process.cwd(), row.storage_path.replace("/api/uploads/", "uploads/"));
      try { fs.unlinkSync(filePath); } catch { }
    }
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Delete staff doc error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
