/** Product origin types that must not appear on Home/Products or out-of-stock pickers. */
export const NON_INVENTORY_ORIGIN_TYPES = new Set(["bill_only", "custom_order"]);

export function productOriginType(product: {
  origin_type?: string | null;
  originType?: string | null;
}): string | null {
  const o = product.origin_type ?? product.originType;
  return o && String(o).trim() ? String(o).trim() : null;
}

export function isInventoryCatalogProduct(product: {
  origin_type?: string | null;
  originType?: string | null;
}): boolean {
  const origin = productOriginType(product);
  return !origin || !NON_INVENTORY_ORIGIN_TYPES.has(origin);
}

export function isBillOnlyProduct(product: {
  origin_type?: string | null;
  originType?: string | null;
}): boolean {
  return productOriginType(product) === "bill_only";
}

/**
 * Dashboard low-stock alerts — Option A:
 * - Never alert when original stocked quantity ≤ 2 (intentional small stock / HUID pieces).
 * - Eligible when original > 2 and remaining quantity is 1 or 2.
 * - Quantity 0 is Out of Stock (not low stock).
 */
export function productMatchesLowStockAlert(product: {
  quantity: number;
  status?: string | null;
  origin_type?: string | null;
  originType?: string | null;
  original_stocked_quantity?: number | null;
  originalStockedQuantity?: number | null;
}): boolean {
  if (!isInventoryCatalogProduct(product)) return false;
  if (String(product.status ?? "in_stock") !== "in_stock") return false;
  const qty = Number(product.quantity);
  if (!Number.isFinite(qty) || qty <= 0 || qty > 2) return false;
  const originalRaw = product.original_stocked_quantity ?? product.originalStockedQuantity;
  const original = Number(originalRaw);
  // Missing original: treat current qty as original (conservative — no alert for qty 1–2 without history).
  if (!Number.isFinite(original) || original <= 0) return false;
  return original > 2;
}
