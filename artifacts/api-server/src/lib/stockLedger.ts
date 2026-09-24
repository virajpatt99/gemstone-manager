import { stockMovementsTable } from "@workspace/db";
import { roundWeight3 } from "./weightMath";

type DbExecutor = {
  insert: typeof import("@workspace/db").db.insert;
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
    metadata: params.metadata ?? null,
  });
}

export function parseLedgerWeight(raw: string | number | null | undefined): number {
  if (raw == null) return 0;
  return roundWeight3(parseFloat(String(raw)));
}
