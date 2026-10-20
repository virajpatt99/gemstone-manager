import {
  prepareProductImageForUpload,
  revokePreparedPreview,
  type PreparedProductImage,
} from "@/lib/prepareProductImageUpload";

export type ProductImageUploadPhase = "preparing" | "uploading";

export type UploadProductImageOptions = {
  /** When set, storage path is bound to this product (required for safe attach). */
  productId?: number;
};

export class ProductImageUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProductImageUploadError";
  }
}

/** Upload one product image (after optional client-side prepare). */
export async function uploadProductImage(
  file: File,
  onPhase?: (phase: ProductImageUploadPhase) => void,
  options?: UploadProductImageOptions,
): Promise<{ url: string; previewUrl: string; prepared: PreparedProductImage }> {
  onPhase?.("preparing");
  const prepared = await prepareProductImageForUpload(file);

  onPhase?.("uploading");
  const formData = new FormData();
  formData.append("file", prepared.blob, prepared.fileName);
  if (options?.productId != null && options.productId > 0) {
    formData.append("productId", String(options.productId));
  }

  const res = await fetch("/api/upload/image", {
    method: "POST",
    credentials: "include",
    body: formData,
  });

  if (!res.ok) {
    revokePreparedPreview(prepared);
    let detail = "Upload failed";
    try {
      const body = await res.json();
      if (body?.error) detail = String(body.error);
    } catch {
      /* ignore */
    }
    throw new ProductImageUploadError(detail);
  }

  const data = (await res.json()) as { url?: string };
  if (!data.url) {
    revokePreparedPreview(prepared);
    throw new ProductImageUploadError("Upload succeeded but no image URL was returned.");
  }

  return { url: data.url, previewUrl: prepared.previewUrl, prepared };
}
