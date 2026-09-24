import { Router, type Request, type Response } from "express";
import type { SessionUser } from "../middlewares/auth";
import { refreshCurrentUser } from "../lib/sessionAuth";
import { downloadFromStorage } from "../lib/storageService";
import { STORAGE_BUCKETS, parseApiStorageUrl } from "../lib/storageRefs";

const router = Router();

function canAccessBucket(user: SessionUser | null | undefined, bucket: string): boolean {
  if (!user) return false;
  switch (bucket) {
    case STORAGE_BUCKETS.products:
    case STORAGE_BUCKETS.purchases:
      return user.role === "owner" || user.role === "manager" || user.role === "worker";
    case STORAGE_BUCKETS.avatars:
      return true;
    default:
      return false;
  }
}

router.get("/storage/*filepath", async (req: Request, res: Response) => {
  const requestPath = decodeURIComponent(req.originalUrl.split("?")[0] ?? "");
  if (requestPath.includes("..") || requestPath.includes("\\")) {
    res.status(400).json({ error: "Invalid path" });
    return;
  }

  const raw = req.params.filepath;
  const joined = Array.isArray(raw) ? raw.join("/") : raw ?? "";
  const apiPath = `/api/storage/${joined}`;
  const parsed = parseApiStorageUrl(apiPath);
  if (!parsed) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  if (parsed.bucket === STORAGE_BUCKETS.staffDocuments || parsed.bucket === STORAGE_BUCKETS.bills) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  let user: SessionUser | null;
  try {
    user = await refreshCurrentUser(req);
  } catch {
    res.status(500).json({ error: "Internal server error" });
    return;
  }
  if (!canAccessBucket(user, parsed.bucket)) {
    if (!user) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  try {
    const file = await downloadFromStorage(parsed.bucket, parsed.objectPath);
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(file.buffer);
  } catch {
    res.status(404).json({ error: "Not found" });
  }
});

export default router;
