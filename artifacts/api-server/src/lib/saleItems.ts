import { db, saleItemsTable, productsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
export { saleLineProductDisplayName, saleItemHasCatalogueSnapshot } from "./saleItemDisplay";
import { saleLineProductDisplayName, saleItemHasCatalogueSnapshot } from "./saleItemDisplay";

export function aggregateSaleItemQuantities(
  items: Array<{ productId: number; pcs?: number | null }>,
  fallbackProductId: number,
): Map<number, number> {
  const map = new Map<number, number>();
  if (items.length > 0) {
    for (const it of items) {
      const pcs = Math.max(1, parseInt(String(it.pcs ?? 1), 10) || 1);
      map.set(it.productId, (map.get(it.productId) ?? 0) + pcs);
    }
    return map;
  }
  map.set(fallbackProductId, 1);
  return map;
}

// Returns the line items for a sale. Legacy sales created before multi-product
// support have no sale_items rows, so we synthesize a single item from the sale
// row (and its raw-SQL `extra` pricing columns, when available).
export async function getSaleItems(sale: any, product?: any, extra?: any): Promise<any[]> {
  const rows = await db.select().from(saleItemsTable).where(eq(saleItemsTable.saleId, sale.id)).orderBy(saleItemsTable.id);
  if (rows.length > 0) {
    return Promise.all(rows.map(async (it) => {
      const hasSnap = saleItemHasCatalogueSnapshot(it);
      // Only touch live products when this line lacks catalogue snapshots (legacy lines).
      let live: typeof productsTable.$inferSelect | undefined;
      if (!hasSnap) {
        const [p] = await db.select().from(productsTable).where(eq(productsTable.id, it.productId));
        live = p;
      }
      const lineDescription = it.description?.trim() || null;
      const snapName = (it as { productName?: string | null }).productName?.trim() || null;
      const originType =
        (it as { originType?: string | null }).originType?.trim()
        || live?.originType
        || null;
      const category =
        (it as { category?: string | null }).category?.trim()
        || (hasSnap ? null : (live?.category ?? null));
      const itemTypeKey =
        (it as { itemTypeKey?: string | null }).itemTypeKey?.trim()
        || (hasSnap ? null : (live?.itemTypeKey ?? null));
      return {
        ...it,
        productName: saleLineProductDisplayName({
          description: lineDescription,
          productName: snapName,
          liveProductName: hasSnap ? null : (live?.name ?? null),
          originType,
          preferSnapshotOnly: hasSnap,
        }),
        productCategory: category,
        itemTypeKey,
        originType,
        // Sale-line snapshots only for invoice identity. Do not overlay live product
        // barcode/displayCode — that would rewrite historical reprints when catalog changes.
        barcode: (it.barcode?.trim() || null) as string | null,
        displayCode: (it.displayCode?.trim() || null) as string | null,
        hsnCode: it.hsnCode ?? null,
        gstRate: it.gstRate ?? null,
        description: lineDescription ?? it.description ?? null,
      };
    }));
  }
  const e = extra ?? {};
  const metalValue = e.metal_value ?? null;
  const making = e.making_charge_amount ?? null;
  const taxable = (metalValue != null && making != null)
    ? String(Number(metalValue) + Number(making)) : (metalValue ?? null);
  return [{
    id: 0,
    saleId: sale.id,
    productId: sale.productId,
    pcs: 1,
    grossWeight: product?.grossWeight ?? null,
    netWeight: product?.weight ?? null,
    purity: product?.purity ?? null,
    metalType: product?.metalType ?? "gold",
    metalRate: e.metal_rate ?? sale.metalRate ?? null,
    metalValue,
    makingChargeType: e.making_charge_type ?? "fixed",
    makingChargeValue: e.making_charge_value ?? null,
    makingChargeAmount: making,
    taxableValue: taxable,
    gstAmount: e.gst_amount ?? null,
    lineTotal: sale.totalAmount ?? null,
    description: product?.name ?? null,
    productName: product?.name ?? null,
    productCategory: product?.category ?? null,
    // Pre-sale_items legacy rows have no line snapshot — do not invent barcode/HSN from live catalog.
    barcode: null,
    displayCode: null,
    hsnCode: null,
    gstRate: null,
    legacyUnsnapshotted: true,
  }];
}
