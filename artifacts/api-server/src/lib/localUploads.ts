import path from "path";
import fs from "fs";

export const UPLOAD_ROOT = path.join(process.cwd(), "uploads");

export const UPLOAD_CATEGORIES = [
  "staff-docs",
  "purchases",
  "bills",
  "products",
  "avatars",
] as const;

export type UploadCategory = (typeof UPLOAD_CATEGORIES)[number];

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".txt": "text/plain",
};

export function isUploadCategory(value: string): value is UploadCategory {
  return (UPLOAD_CATEGORIES as readonly string[]).includes(value);
}

/** Resolve a safe absolute path under uploads/{category}/. Returns null if invalid. */
export function resolveUploadFile(category: string, filename: string): string | null {
  if (!isUploadCategory(category)) return null;
  if (!filename || filename !== path.basename(filename)) return null;
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) return null;

  const categoryDir = path.join(UPLOAD_ROOT, category);
  const resolved = path.resolve(categoryDir, filename);
  const relative = path.relative(categoryDir, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;

  return resolved;
}

export function contentTypeForFile(filePath: string): string {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

export function fileExists(filePath: string): boolean {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}
