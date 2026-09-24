import { Router, type Request, type Response } from "express";
import type { SessionUser } from "../middlewares/auth";
import { refreshCurrentUser } from "../lib/sessionAuth";
import {
  resolveUploadFile,
  contentTypeForFile,
  fileExists,
  type UploadCategory,
} from "../lib/localUploads";

const router = Router();

function canAccessCategory(user: SessionUser | undefined, category: UploadCategory): boolean {
  if (!user) return false;
  switch (category) {
    case "staff-docs":
      return user.role === "owner";
    case "purchases":
    case "products":
      return user.role === "owner" || user.role === "manager" || user.role === "worker";
    case "bills":
      return user.role === "owner" || user.role === "manager";
    case "avatars":
      return true;
    default:
      return false;
  }
}

router.get("/uploads/*filepath", async (req: Request, res: Response) => {
  const requestPath = decodeURIComponent(req.originalUrl.split("?")[0] ?? "");
  if (requestPath.includes("..") || requestPath.includes("\\")) {
    res.status(400).json({ error: "Invalid path" });
    return;
  }

  const raw = req.params.filepath;
  const parts = (Array.isArray(raw) ? raw.join("/") : raw ?? "").split("/").filter(Boolean);
  if (parts.length !== 2) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const [category, filename] = parts;
  if (!resolveUploadFile(category, filename)) {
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
  if (!user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  if (!canAccessCategory(user, category as UploadCategory)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const absolutePath = resolveUploadFile(category, filename)!;
  if (!fileExists(absolutePath)) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  res.setHeader("Content-Type", contentTypeForFile(absolutePath));
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.sendFile(absolutePath, (err) => {
    if (err && !res.headersSent) {
      res.status(500).json({ error: "Failed to serve file" });
    }
  });
});

export default router;
