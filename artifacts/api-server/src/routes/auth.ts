import { Router } from "express";
import bcrypt from "bcryptjs";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import {
  checkLoginAllowed,
  checkLoginIpAllowed,
  checkPinChangeAllowed,
  clearLoginAttempts,
  clearPinChangeAttempts,
  recordLoginFailure,
  recordLoginIpFailure,
  recordPinChangeFailure,
} from "../lib/loginRateLimit";
import {
  invalidateUserSessions,
  refreshCurrentUser,
  toSessionUser,
} from "../lib/sessionAuth";
import multer from "multer";
import { resolveUploadClientError } from "../lib/safeErrors";
import {
  assertStorageAvailableForUpload,
  getBucketSpec,
  isProductionEnvironment,
  isSupabaseStorageConfigured,
  uploadToStorage,
} from "../lib/storageService";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const router = Router();

router.post("/auth/login", async (req, res) => {
  try {
    const { mobile, pin } = req.body;
    if (!mobile || !pin) {
      res.status(400).json({ error: "Mobile and PIN required" });
      return;
    }
    const clientIp = req.ip ?? "unknown";
    const mobileRate = checkLoginAllowed(mobile);
    if (!mobileRate.allowed) {
      res.status(429).json({
        error: "Too many login attempts. Try again later.",
        retryAfterSec: mobileRate.retryAfterSec,
      });
      return;
    }
    const ipRate = checkLoginIpAllowed(clientIp);
    if (!ipRate.allowed) {
      res.status(429).json({
        error: "Too many login attempts. Try again later.",
        retryAfterSec: ipRate.retryAfterSec,
      });
      return;
    }
    const [user] = await db.select().from(usersTable).where(eq(usersTable.mobile, mobile));
    if (!user) {
      recordLoginFailure(mobile);
      recordLoginIpFailure(clientIp);
      res.status(401).json({ error: "Invalid mobile or PIN" });
      return;
    }
    const valid = await bcrypt.compare(pin, user.pinHash);
    if (!valid) {
      recordLoginFailure(mobile);
      recordLoginIpFailure(clientIp);
      res.status(401).json({ error: "Invalid mobile or PIN" });
      return;
    }
    if (user.status === "inactive" || user.status === "archived") {
      res.status(403).json({
        error:
          user.status === "archived"
            ? "Account is archived. Contact the shop owner."
            : "Account is inactive. Contact the shop owner.",
      });
      return;
    }
    clearLoginAttempts(mobile);
    const sessionUser = { id: user.id, name: user.name, mobile: user.mobile, role: user.role, avatarUrl: user.avatarUrl ?? null };
    req.session.regenerate((regenErr) => {
      if (regenErr) {
        logger.error({ err: regenErr }, "Session regenerate error");
        res.status(500).json({ error: "Internal server error" });
        return;
      }
      req.session.user = sessionUser;
      req.session.save((saveErr) => {
        if (saveErr) {
          logger.error({ err: saveErr }, "Session save error");
          res.status(500).json({ error: "Internal server error" });
          return;
        }
        res.json(sessionUser);
      });
    });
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
  try {
    const user = await refreshCurrentUser(req);
    if (!user) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    res.json(user);
  } catch (err) {
    logger.error({ err }, "Get me error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/auth/upload-avatar", upload.single("avatar"), async (req, res) => {
  try {
    const sessionUser = await refreshCurrentUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }

    assertStorageAvailableForUpload();
    const spec = getBucketSpec("avatars");
    if (req.file.size > spec.maxBytes) {
      res.status(400).json({ error: `File exceeds maximum size of ${Math.round(spec.maxBytes / 1024 / 1024)} MB` });
      return;
    }

    const result = await uploadToStorage(
      "avatars",
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      `avatars/${sessionUser.id}`,
    );
    res.json({ avatarUrl: result.accessUrl });
  } catch (err) {
    logger.error({ err }, "Avatar upload error");
    const { status, error } = resolveUploadClientError(err, {
      storageUnconfiguredStatus: isProductionEnvironment() && !isSupabaseStorageConfigured() ? 503 : 400,
    });
    res.status(status).json({ error });
  }
});

router.patch("/auth/me", async (req, res) => {
  try {
    const sessionUser = await refreshCurrentUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }

    const { name, currentPin, newPin, avatarUrl } = req.body;

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, sessionUser.id));
    if (!user) {
      res.status(401).json({ error: "Not authenticated" });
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
      const pinChangeRate = checkPinChangeAllowed(sessionUser.id);
      if (!pinChangeRate.allowed) {
        res.status(429).json({
          error: "Too many attempts. Try again later.",
          retryAfterSec: pinChangeRate.retryAfterSec,
        });
        return;
      }
      if (!currentPin) {
        res.status(400).json({ error: "Current PIN required to set a new PIN" });
        return;
      }
      const valid = await bcrypt.compare(currentPin, user.pinHash);
      if (!valid) {
        recordPinChangeFailure(sessionUser.id);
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

    const pinChanged = updates.pinHash !== undefined;
    const currentSid = req.sessionID;

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(usersTable).set(updates).where(eq(usersTable.id, user.id)).returning();
      if (!row) return null;
      if (pinChanged) {
        await invalidateUserSessions(tx, user.id, { exceptSid: currentSid });
      }
      return row;
    });

    if (!updated) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }

    if (pinChanged) {
      clearPinChangeAttempts(sessionUser.id);
    }

    req.session.user = toSessionUser(updated);
    res.json({
      id: updated.id,
      name: updated.name,
      mobile: updated.mobile,
      role: updated.role,
      avatarUrl: updated.avatarUrl ?? null,
    });
  } catch (err) {
    logger.error({ err }, "Update profile error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
