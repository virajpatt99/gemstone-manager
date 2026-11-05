import { productsTable, stockAdjustmentsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { insertAuditLog } from "./auditLog";
import { nextStockAdjustmentReference } from "./inventoryReferences";
import { insertStockMovement } from "./stockLedger";
import { statusFromQuantity } from "./productHelpers";

export const PRODUCT_EDIT_QUANTITY_REASON = "Quantity updated in product edit";

type QuantityTx = {
  execute: typeof import("@workspace/db").db.execute;
  insert: typeof import("@workspace/db").db.insert;
  update: typeof import("@workspace/db").db.update;
};

export function parseNonNegativeIntegerQuantity(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return null;
  return parseInt(text, 10);
}

export async function applyProductQuantityChange(
  tx: QuantityTx,
  params: {
    productId: number;
    newQuantity: number;
    expectedQuantity?: number | null;
    user: { id: number; name: string };
    reason?: string;
  },
): Promise<{ changed: boolean; quantityBefore: number; quantityAfter: number }> {
  const locked = await tx.execute(
    sql`SELECT id, quantity, barcode, name FROM products WHERE id = ${params.productId} FOR UPDATE`,
  );
  const product = locked.rows[0] as {
    id: number;
    quantity: number;
    barcode: string | null;
    name: string;
  } | undefined;

  if (!product) throw new Error("NOT_FOUND");

  const systemQty = product.quantity;
  if (params.expectedQuantity != null && Number(params.expectedQuantity) !== systemQty) {
    throw new Error("STALE_QUANTITY");
  }

  if (params.newQuantity === systemQty) {
    return { changed: false, quantityBefore: systemQty, quantityAfter: systemQty };
  }

  const reason = (params.reason ?? PRODUCT_EDIT_QUANTITY_REASON).trim();
  const delta = params.newQuantity - systemQty;
  const reference = await nextStockAdjustmentReference(tx);

  const [record] = await tx.insert(stockAdjustmentsTable).values({
    productId: params.productId,
    systemQuantity: systemQty,
    physicalCount: params.newQuantity,
    adjustmentDelta: delta,
    quantityAfter: params.newQuantity,
    reason,
    reference,
    createdBy: params.user.id,
    metadata: { source: "product_edit" },
  }).returning();

  if (delta > 0) {
    await tx.execute(sql`
      UPDATE products
      SET quantity = ${params.newQuantity},
          status = ${statusFromQuantity(params.newQuantity)},
          original_stocked_quantity = GREATEST(original_stocked_quantity, 0) + ${delta},
          updated_at = NOW()
      WHERE id = ${params.productId}
    `);
  } else {
    await tx.update(productsTable).set({
      quantity: params.newQuantity,
      status: statusFromQuantity(params.newQuantity),
    }).where(eq(productsTable.id, params.productId));
  }

  await insertStockMovement(tx, {
    movementType: "manual_adjustment",
    entityType: "stock_adjustment",
    entityId: record.id,
    productId: params.productId,
    quantityDelta: delta,
    quantityBefore: systemQty,
    quantityAfter: params.newQuantity,
    reference,
    userId: params.user.id,
    userName: params.user.name,
    reason,
  });

  await insertAuditLog(tx, params.user.id, params.user.name, "stock_adjusted", "product", params.productId, {
    reference,
    productId: params.productId,
    barcode: product.barcode,
    systemQuantity: systemQty,
    physicalCount: params.newQuantity,
    delta,
    quantityAfter: params.newQuantity,
    reason,
    source: "product_edit",
  });

  return { changed: true, quantityBefore: systemQty, quantityAfter: params.newQuantity };
}
