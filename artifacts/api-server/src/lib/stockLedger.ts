import { stockMovementsTable } from "@workspace/db";
import { sql, type SQL } from "drizzle-orm";
import { saleDescription, variantColorOf } from "@workspace/jewellery-items";
import { roundWeight3 } from "./weightMath";

type DbExecutor = {
  insert: typeof import("@workspace/db").db.insert;
  execute?: (query: SQL) => Promise<{ rows: unknown[] }>;
};

export type StockMovementType =
  | "sale"
  | "sale_void"
  | "exchange_return"
  | "exchange_replacement"
  | "purchase_restock"
  | "opening_stock"
  | "manual_adjustment";

export async function insertStockMovement(
  dbOrTx: DbExecutor,
  params: {
    movementType: StockMovementType;
    entityType: string;
    entityId: number;
    productId: number;
    quantityDelta: number;
    quantityBefore: number;
    quantityAfter: number;
    reference?: string | null;
    userId?: number | null;
    userName?: string | null;
    reason?: string | null;
    metadata?: unknown;
  },
) {
  const { quantityBefore, quantityDelta, quantityAfter } = params;
  if (quantityBefore + quantityDelta !== quantityAfter) {
    throw new Error("STOCK_LEDGER_INTEGRITY");
  }

  let productLabel: string | null = null;
  let variantColor: string | null = null;
  if (dbOrTx.execute) {
    const found = await dbOrTx.execute(sql`
      SELECT name, variant_color, tracking_mode
      FROM products
      WHERE id = ${params.productId}
    `);
    const product = found.rows[0] as {
      name?: string | null;
      variant_color?: string | null;
      tracking_mode?: string | null;
    } | undefined;
    if (product) {
      productLabel = saleDescription({
        name: product.name,
        variant_color: product.variant_color,
        tracking_mode: product.tracking_mode,
      });
      const color = variantColorOf({
        variant_color: product.variant_color,
        tracking_mode: product.tracking_mode,
      });
      variantColor = color || null;
    }
  }

  await dbOrTx.insert(stockMovementsTable).values({
    movementType: params.movementType,
    entityType: params.entityType,
    entityId: params.entityId,
    productId: params.productId,
    quantityDelta,
    quantityBefore,
    quantityAfter,
    reference: params.reference ?? null,
    userId: params.userId ?? undefined,
    userName: params.userName ?? undefined,
    reason: params.reason ?? null,
    productLabel,
    variantColor,
    metadata: params.metadata ?? null,
  });
}

export function parseLedgerWeight(raw: string | number | null | undefined): number {
  if (raw == null) return 0;
  return roundWeight3(parseFloat(String(raw)));
}
