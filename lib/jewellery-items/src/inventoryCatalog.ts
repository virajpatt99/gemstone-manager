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

/** Dashboard low-stock alerts: in-stock catalog SKUs with qty 0–2. */
export function productMatchesLowStockAlert(product: {
  quantity: number;
  status?: string | null;
  origin_type?: string | null;
  originType?: string | null;
}): boolean {
  if (!isInventoryCatalogProduct(product)) return false;
  if (String(product.status ?? "in_stock") !== "in_stock") return false;
  return product.quantity <= 2;
}
