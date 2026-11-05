/** Classify existing product rows for HUID vs quantity-tracked catalogue views. */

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

/**
 * Sold / out of stock: any catalogue piece with qty ≤ 0 or status sold
 * (HUID pieces and quantity-tracked bulk).
 */
export function isSoldHuidPiece(product: HuidInventoryProduct): boolean {
  return productQuantity(product) <= 0 || product.status === "sold";
}

/** Available individual piece still in inventory (has HUID). */
export function isAvailableHuidPiece(product: HuidInventoryProduct): boolean {
  return Boolean(productHuid(product)) && !isSoldHuidPiece(product);
}

/** Quantity-based stock with no individual HUID. */
export function isNonHuidProduct(product: HuidInventoryProduct): boolean {
  return !productHuid(product);
}
