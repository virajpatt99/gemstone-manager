import { parseApiStorageUrl, STORAGE_BUCKETS } from "./storageRefs";

/** Storage object prefix that binds an uploaded file to one product id. */
export function productImagePathPrefix(productId: number): string {
  return `products/${productId}`;
}

export function isProductBoundObjectPath(objectPath: string, productId: number): boolean {
  const prefix = `${productImagePathPrefix(productId)}/`;
  return objectPath.startsWith(prefix) && !objectPath.includes("..");
}

/**
 * Validate a client-facing /api/storage/... URL is a products-bucket object
 * bound to the given product id (prevents retargeting another product's image).
 */
export function validateProductBoundImageUrl(
  url: string,
  productId: number,
): { ok: true; objectPath: string } | { ok: false; error: string } {
  const parsed = parseApiStorageUrl(url.trim());
  if (!parsed || parsed.bucket !== STORAGE_BUCKETS.products) {
    return { ok: false, error: "Image URL must be an uploaded product storage object" };
  }
  if (!isProductBoundObjectPath(parsed.objectPath, productId)) {
    return { ok: false, error: "Image does not belong to this product" };
  }
  return { ok: true, objectPath: parsed.objectPath };
}
