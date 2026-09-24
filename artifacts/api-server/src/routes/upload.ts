import { Router } from "express";
import multer from "multer";
import { requireStaff } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { resolveUploadClientError } from "../lib/safeErrors";
import {
  assertStorageAvailableForUpload,
  getBucketSpec,
  isProductionEnvironment,
  isSupabaseStorageConfigured,
  uploadToStorage,
} from "../lib/storageService";

const router = Router();

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

router.post("/upload/image", requireStaff, memoryUpload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }

    assertStorageAvailableForUpload();
    const spec = getBucketSpec("products");
    if (req.file.size > spec.maxBytes) {
      res.status(400).json({ error: `File exceeds maximum size of ${Math.round(spec.maxBytes / 1024 / 1024)} MB` });
      return;
    }

    const result = await uploadToStorage(
      "products",
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      "products",
    );
    res.json({ url: result.accessUrl });
  } catch (err) {
    logger.error({ err }, "Product image upload error");
    const { status, error } = resolveUploadClientError(err, {
      storageUnconfiguredStatus: isProductionEnvironment() && !isSupabaseStorageConfigured() ? 503 : 400,
    });
    res.status(status).json({ error });
  }
});

router.post("/upload/purchase-document", requireStaff, memoryUpload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }

    assertStorageAvailableForUpload();
    const spec = getBucketSpec("purchases");
    if (req.file.size > spec.maxBytes) {
      res.status(400).json({ error: `File exceeds maximum size of ${Math.round(spec.maxBytes / 1024 / 1024)} MB` });
      return;
    }

    const result = await uploadToStorage(
      "purchases",
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      "purchases",
    );
    res.json({ url: result.accessUrl });
  } catch (err) {
    logger.error({ err }, "Purchase document upload error");
    const { status, error } = resolveUploadClientError(err, {
      storageUnconfiguredStatus: isProductionEnvironment() && !isSupabaseStorageConfigured() ? 503 : 400,
    });
    res.status(status).json({ error });
  }
});

export default router;
