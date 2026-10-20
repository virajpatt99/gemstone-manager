/** Client-side accept attribute aligned with products storage bucket MIME rules. */
export const PRODUCT_IMAGE_ACCEPT_ATTR = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Empty MIME is allowed (some mobile galleries omit type); extension is checked loosely. */
export function isAllowedProductImageFile(file: { type?: string; name?: string }): boolean {
  const mime = String(file.type ?? "").trim().toLowerCase();
  if (mime === "image/jpg" || mime === "image/pjpeg") return true;
  if (mime && ALLOWED.has(mime)) return true;
  if (!mime) {
    const name = String(file.name ?? "").toLowerCase();
    return /\.(jpe?g|png|webp)$/.test(name);
  }
  return false;
}

export function productImageRejectReason(file: { type?: string; name?: string; size?: number }, maxBytes = 15 * 1024 * 1024): string | null {
  if (!isAllowedProductImageFile(file)) {
    return "Use a JPEG, PNG, or WebP image";
  }
  if (typeof file.size === "number" && file.size > maxBytes) {
    return `Image must be under ${Math.round(maxBytes / (1024 * 1024))} MB`;
  }
  if (typeof file.size === "number" && file.size <= 0) {
    return "Image file is empty";
  }
  return null;
}
