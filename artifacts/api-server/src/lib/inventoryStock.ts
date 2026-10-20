import { and, eq, isNull, lte, notInArray, or, type SQL } from "drizzle-orm";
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

/** Home dashboard low-stock alerts: restock candidates only (matches inventory catalog rules). */
export function lowStockAlertWhere(): SQL {
  return and(
    lte(productsTable.quantity, 2),
    eq(productsTable.status, "in_stock"),
    inventoryCatalogWhere(),
  )!;
}
