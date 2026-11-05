import { and, eq, gt, isNull, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { productsTable } from "@workspace/db";
import {
  isInventoryCatalogProduct,
  NON_INVENTORY_ORIGIN_TYPES,
  productMatchesLowStockAlert,
} from "@workspace/jewellery-items/inventoryCatalog";

export { productMatchesLowStockAlert };

/** Whether sale void, exchanges, and stock ledger should treat this product as inventory. */
export function productTracksInventoryStock(product: {
  origin_type?: string | null;
  originType?: string | null;
}): boolean {
  return isInventoryCatalogProduct(product);
}

/** Products page / Home Products KPI: exclude bill-only and custom_order origins. */
export function inventoryCatalogWhere(): SQL {
  return or(
    isNull(productsTable.originType),
    notInArray(productsTable.originType, [...NON_INVENTORY_ORIGIN_TYPES]),
  )!;
}

/**
 * Home dashboard low-stock alerts — Option A:
 * original_stocked_quantity > 2, remaining qty 1 or 2, still in_stock.
 */
export function lowStockAlertWhere(): SQL {
  return and(
    gt(productsTable.quantity, 0),
    lte(productsTable.quantity, 2),
    gt(productsTable.originalStockedQuantity, 2),
    eq(productsTable.status, "in_stock"),
    inventoryCatalogWhere(),
  )!;
}

/** SQL fragment for bumping original stocked qty on positive intake (never decreases). */
export function bumpOriginalStockedQuantitySql(addedPcs: number): SQL {
  const n = Math.max(0, Math.floor(addedPcs));
  return sql`GREATEST(original_stocked_quantity, 0) + ${n}`;
}
