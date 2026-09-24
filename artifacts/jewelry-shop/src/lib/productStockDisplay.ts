export type ProductStockBadgeKey = "inStock" | "outOfStock" | "sold";

/** Display label key for product detail badge — does not change inventory rules. */
export function productStockBadgeKey(
  quantity: number,
  salesHistoryCount: number,
): ProductStockBadgeKey {
  if (quantity > 0) return "inStock";
  if (salesHistoryCount > 0) return "sold";
  return "outOfStock";
}
