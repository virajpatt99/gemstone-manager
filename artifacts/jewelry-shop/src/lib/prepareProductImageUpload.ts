/** Skip re-encode below this size (already small enough for upload). */
const SKIP_PREPARE_MAX_BYTES = 350_000;
/** Re-encode when longest edge exceeds this (phone originals are often 3000px+). */
const MAX_EDGE_PX = 1600;
const JPEG_QUALITY = 0.8;

export type PreparedProductImage = {
  blob: Blob;
  fileName: string;
  previewUrl: string;
  prepared: boolean;
};

function extForMime(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

/**
 * Downscale large photos before upload (canvas), preserving aspect ratio.
 * Uses createImageBitmap orientation when supported. Skips small JPEGs.
 */
export async function prepareProductImageForUpload(file: File): Promise<PreparedProductImage> {
  const previewUrl = URL.createObjectURL(file);
  if (
    file.size <= SKIP_PREPARE_MAX_BYTES &&
    (file.type === "image/jpeg" || file.type === "image/webp")
  ) {
    return { blob: file, fileName: file.name, previewUrl, prepared: false };
  }

  if (!file.type.startsWith("image/")) {
    return { blob: file, fileName: file.name, previewUrl, prepared: false };
  }

  let bitmap: ImageBitmap | null = null;
  try {
    // Prefer EXIF orientation when the browser supports it (faster correct upright photos).
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  } catch {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      return { blob: file, fileName: file.name, previewUrl, prepared: false };
    }
  }

  const { width, height } = bitmap;
  const longest = Math.max(width, height);
  if (longest <= MAX_EDGE_PX && file.size <= 1.25 * 1024 * 1024) {
    bitmap.close();
    return { blob: file, fileName: file.name, previewUrl, prepared: false };
  }

  const scale = longest > MAX_EDGE_PX ? MAX_EDGE_PX / longest : 1;
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return { blob: file, fileName: file.name, previewUrl, prepared: false };
  }

  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  const useJpeg = file.type !== "image/png";
  const mime = useJpeg ? "image/jpeg" : "image/png";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), mime, useJpeg ? JPEG_QUALITY : undefined),
  );

  if (!blob || blob.size === 0) {
    return { blob: file, fileName: file.name, previewUrl, prepared: false };
  }

  if (blob.size >= file.size * 0.95 && file.type === mime) {
    return { blob: file, fileName: file.name, previewUrl, prepared: false };
  }

  URL.revokeObjectURL(previewUrl);
  const optimizedPreview = URL.createObjectURL(blob);
  const base = file.name.replace(/\.[^.]+$/, "") || "product";
  return {
    blob,
    fileName: `${base}.${extForMime(mime)}`,
    previewUrl: optimizedPreview,
    prepared: true,
  };
}

export function revokePreparedPreview(prepared: PreparedProductImage): void {
  try {
    URL.revokeObjectURL(prepared.previewUrl);
  } catch {
    /* ignore */
  }
}
