import { Router } from "express";
import bcrypt from "bcryptjs";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import multer from "multer";
import { randomUUID } from "crypto";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

async function uploadAvatarToLocalDisk(buffer: Buffer, originalname: string): Promise<string> {
  const fs = await import("fs");
  const path = await import("path");
  const ext = originalname.split(".").pop() ?? "jpg";
  const filename = `${randomUUID()}.${ext}`;
  const uploadsDir = path.join(process.cwd(), "uploads", "avatars");
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, filename), buffer);
  return `/api/uploads/avatars/${filename}`;
}

const router = Router();

router.post("/auth/login", async (req, res) => {
  try {
    const { mobile, pin } = req.body;
    if (!mobile || !pin) {
      res.status(400).json({ error: "Mobile and PIN required" });
      return;
    }
    const [user] = await db.select().from(usersTable).where(eq(usersTable.mobile, mobile));
    if (!user) {
      res.status(401).json({ error: "Invalid mobile or PIN" });
      return;
    }
    const valid = await bcrypt.compare(pin, user.pinHash);
    if (!valid) {
      res.status(401).json({ error: "Invalid mobile or PIN" });
      return;
    }
    req.session.user = { id: user.id, name: user.name, mobile: user.mobile, role: user.role, avatarUrl: user.avatarUrl ?? null };
    res.json({ id: user.id, name: user.name, mobile: user.mobile, role: user.role, avatarUrl: user.avatarUrl ?? null });
  } catch (err) {
    logger.error({ err }, "Login error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/auth/logout", (req, res) => {
  req.session.destroy(() => {});
  res.json({ success: true });
});

router.get("/auth/me", async (req, res) => {
  if (!req.session.user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.session.user.id));
    if (!user) { res.status(401).json({ error: "Not authenticated" }); return; }
    req.session.user = { id: user.id, name: user.name, mobile: user.mobile, role: user.role, avatarUrl: user.avatarUrl ?? null };
    res.json(req.session.user);
  } catch (err) {
    logger.error({ err }, "Get me error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/auth/upload-avatar", upload.single("avatar"), async (req, res) => {
  if (!req.session.user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  try {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }
    if (!req.file.mimetype.startsWith("image/")) {
      res.status(400).json({ error: "File must be an image" });
      return;
    }
    const avatarUrl = await uploadAvatarToLocalDisk(req.file.buffer, req.file.originalname);
    res.json({ avatarUrl });
  } catch (err) {
    logger.error({ err }, "Avatar upload error");
    res.status(500).json({ error: "Upload failed" });
  }
});

router.patch("/auth/me", async (req, res) => {
  if (!req.session.user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  try {
    const { name, currentPin, newPin, avatarUrl } = req.body;

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.session.user.id));
    if (!user) {
      res.status(401).json({ error: "User not found" });
      return;
    }

    const updates: Partial<{ name: string; pinHash: string; avatarUrl: string }> = {};

    if (name !== undefined) {
      if (typeof name !== "string" || name.trim().length < 2) {
        res.status(400).json({ error: "Name must be at least 2 characters" });
        return;
      }
      updates.name = name.trim();
    }

    if (newPin !== undefined) {
      if (!currentPin) {
        res.status(400).json({ error: "Current PIN required to set a new PIN" });
        return;
      }
      const valid = await bcrypt.compare(currentPin, user.pinHash);
      if (!valid) {
        res.status(401).json({ error: "Current PIN is incorrect" });
        return;
      }
      if (typeof newPin !== "string" || newPin.length !== 4 || !/^\d{4}$/.test(newPin)) {
        res.status(400).json({ error: "New PIN must be exactly 4 digits" });
        return;
      }
      updates.pinHash = await bcrypt.hash(newPin, 10);
    }

    if (avatarUrl !== undefined) {
      if (typeof avatarUrl === "string" && avatarUrl.trim().length > 0) {
        updates.avatarUrl = avatarUrl.trim();
      }
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "Nothing to update" });
      return;
    }

    const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, user.id)).returning();
    req.session.user = { id: updated.id, name: updated.name, mobile: updated.mobile, role: updated.role, avatarUrl: updated.avatarUrl ?? null };
    res.json({ id: updated.id, name: updated.name, mobile: updated.mobile, role: updated.role, avatarUrl: updated.avatarUrl ?? null });
  } catch (err) {
    logger.error({ err }, "Update profile error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
