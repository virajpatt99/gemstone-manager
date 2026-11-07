/**
 * Pure voided-sale accounting rules (no DB imports).
 * Voided invoices remain in history; they must not count as receivables or valid sales.
 */

/** Statuses that may carry a collectible outstanding balance. */
export const COLLECTIBLE_RECEIVABLE_STATUSES = ["pending", "partial"] as const;

/** Valid sale statuses for revenue / bill counts (excludes voided). */
export const ACTIVE_VALID_SALE_STATUSES = ["pending", "partial", "completed"] as const;

export type SaleAccountingLike = {
  status?: string | null;
  voidedAt?: Date | string | null;
  voided_at?: Date | string | null;
  remainingAmount?: number | string | null;
  remaining_amount?: number | string | null;
  totalAmount?: number | string | null;
  total_amount?: number | string | null;
  advancePaid?: number | string | null;
  advance_paid?: number | string | null;
};

export function isSaleVoidedAccounting(sale: SaleAccountingLike): boolean {
  return sale.status === "voided" || sale.voidedAt != null || sale.voided_at != null;
}

/** True when remaining balance is still money owed (never for voided sales). */
export function isCollectibleReceivableSale(sale: SaleAccountingLike): boolean {
  if (isSaleVoidedAccounting(sale)) return false;
  if (sale.status !== "pending" && sale.status !== "partial") return false;
  const remaining = Number(sale.remainingAmount ?? sale.remaining_amount ?? 0);
  return Number.isFinite(remaining) && remaining > 0;
}

/** True when a sale counts toward valid sales / revenue totals. */
export function isActiveValidSale(sale: SaleAccountingLike): boolean {
  if (isSaleVoidedAccounting(sale)) return false;
  return (
    sale.status === "pending" ||
    sale.status === "partial" ||
    sale.status === "completed"
  );
}

export function remainingAmountValue(sale: SaleAccountingLike): number {
  const n = Number(sale.remainingAmount ?? sale.remaining_amount ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Sum only collectible remaining amounts (voided → 0 contribution). */
export function sumCollectibleRemaining(sales: SaleAccountingLike[]): number {
  return sales.reduce((sum, sale) => {
    if (!isCollectibleReceivableSale(sale)) return sum;
    return sum + Math.max(0, remainingAmountValue(sale));
  }, 0);
}

/** Sum invoice totals for valid (non-voided) sales only. */
export function sumActiveValidSaleTotals(sales: SaleAccountingLike[]): number {
  return sales.reduce((sum, sale) => {
    if (!isActiveValidSale(sale)) return sum;
    const n = Number(sale.totalAmount ?? sale.total_amount ?? 0);
    return sum + (Number.isFinite(n) ? n : 0);
  }, 0);
}

/** Raw SQL fragment for report queries (alias `s`). */
export const ACTIVE_VALID_SALE_SQL =
  `s.status IN ('pending', 'partial', 'completed') AND s.voided_at IS NULL`;

/** Raw SQL fragment for collectible receivable aggregates (alias `s`). */
export const COLLECTIBLE_RECEIVABLE_SQL =
  `s.status IN ('pending', 'partial') AND s.voided_at IS NULL AND CAST(s.remaining_amount AS DECIMAL) > 0`;
