/** Default reason for stock intake initiated from an active sale bill. */
export const BILLING_STOCK_REASON = "Added during sale billing";

export type StockIntakeMechanism = "opening_stock" | "stock_adjustment";

export function shouldUseStockAdjustmentAfterOpeningFailure(errorMessage: string): boolean {
  const msg = errorMessage.toLowerCase();
  return (
    msg.includes("stock movement history") ||
    msg.includes("opening stock has already been recorded")
  );
}

/** Stock adjustment sets absolute physical count; additive intake from current system qty. */
export function computeAdjustmentPhysicalCount(systemQuantity: number, addQuantity: number): number {
  const current = Math.max(0, Math.floor(systemQuantity));
  const add = Math.max(0, Math.floor(addQuantity));
  return current + add;
}

export function isMaterialOriginProduct(product: {
  source_material_lot_id?: number | null;
  sourceMaterialLotId?: number | null;
  origin_type?: string | null;
  originType?: string | null;
}): boolean {
  if (product.source_material_lot_id ?? product.sourceMaterialLotId) return true;
  const origin = product.origin_type ?? product.originType;
  return origin === "material_lot" || origin === "material_refinement";
}

import { isBillOnlyProduct } from "../../../../lib/jewellery-items/src/inventoryCatalog.ts";

export function productNeedsStockBeforeSale(product: {
  quantity?: number | string | null;
  status?: string | null;
  origin_type?: string | null;
  originType?: string | null;
}): boolean {
  if (isBillOnlyProduct(product)) {
    const qty = parseInt(String(product.quantity ?? 0), 10);
    return qty <= 0;
  }
  const qty = parseInt(String(product.quantity ?? 0), 10);
  return qty <= 0 || product.status === "sold";
}
