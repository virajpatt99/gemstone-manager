import { sql, type SQL } from "drizzle-orm";
import { isInventoryCatalogProduct } from "@workspace/jewellery-items/inventoryCatalog";

export function hasMaterialOriginTraceability(product: {
  sourceMaterialLotId?: number | null;
  source_material_lot_id?: number | null;
  originType?: string | null;
  origin_type?: string | null;
}): boolean {
  const lotId = product.sourceMaterialLotId ?? product.source_material_lot_id;
  const origin = product.originType ?? product.origin_type;
  return lotId != null || origin === "material_lot" || origin === "material_refinement";
}

type DbExec = { execute: (q: SQL) => Promise<{ rows: unknown[] }> };

export async function productHasStockMovements(db: DbExec, productId: number): Promise<boolean> {
  const rows = await db.execute(sql`
    SELECT 1 FROM stock_movements WHERE product_id = ${productId} LIMIT 1
  `);
  return rows.rows.length > 0;
}

export async function productHasOpeningStockMovement(db: DbExec, productId: number): Promise<boolean> {
  const rows = await db.execute(sql`
    SELECT 1 FROM stock_movements
    WHERE product_id = ${productId} AND movement_type = 'opening_stock'
    LIMIT 1
  `);
  return rows.rows.length > 0;
}

export async function isLegacyOpeningStockManual(
  db: DbExec,
  productId: number,
  quantity: number,
): Promise<boolean> {
  if (quantity <= 0) return false;
  return !(await productHasStockMovements(db, productId));
}

/** Block product-edit quantity changes that bypass material traceability rules. */
export function quantityEditBlockedReason(product: {
  sourceMaterialLotId?: number | null;
  source_material_lot_id?: number | null;
  originType?: string | null;
  origin_type?: string | null;
}): string | null {
  if (hasMaterialOriginTraceability(product)) {
    return "Products created from material cannot have quantity changed via product edit. Use stock adjustment instead.";
  }
  if (!isInventoryCatalogProduct(product)) {
    return "Bill-only and custom-order lines are not inventory stock and cannot be quantity-edited here.";
  }
  return null;
}
