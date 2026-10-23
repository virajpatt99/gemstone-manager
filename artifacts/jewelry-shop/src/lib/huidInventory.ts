/** Classify existing product rows. A HUID piece is one product with its own HUID, not a bulk quantity. */

export type HuidInventoryProduct = {
  huid?: string | null;
  quantity?: number | string | null;
  status?: string | null;
};

export function productHuid(product: HuidInventoryProduct): string {
  return String(product.huid ?? "").trim();
}

export function productQuantity(product: HuidInventoryProduct): number {
  const n = parseInt(String(product.quantity ?? 0), 10);
  return Number.isFinite(n) ? n : 0;
}

/** Sold individual piece: has a HUID and is no longer available. */
export function isSoldHuidPiece(product: HuidInventoryProduct): boolean {
  if (!productHuid(product)) return false;
  return productQuantity(product) <= 0 || product.status === "sold";
}

/** Available individual piece still in inventory. */
export function isAvailableHuidPiece(product: HuidInventoryProduct): boolean {
  return Boolean(productHuid(product)) && !isSoldHuidPiece(product);
}

/** Quantity-based stock with no individual HUID. */
export function isNonHuidProduct(product: HuidInventoryProduct): boolean {
  return !productHuid(product);
}
