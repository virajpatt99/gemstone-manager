/** Shared sale status presentation — UI only; does not change stored financial fields. */

export type SaleStatusLike = {
  status?: string | null;
  voidedAt?: unknown;
  voided_at?: unknown;
  remainingAmount?: number | string | null;
};

export type SaleStatusStyleKey = "pending" | "partial" | "completed" | "voided";
export type SaleStatusLabelKey = "pending" | "partial" | "paid" | "voided";

export function isSaleVoided(sale: SaleStatusLike): boolean {
  return sale.status === "voided" || sale.voidedAt != null || sale.voided_at != null;
}

export function saleStatusStyleKey(sale: SaleStatusLike): SaleStatusStyleKey {
  if (isSaleVoided(sale)) return "voided";
  if (sale.status === "partial") return "partial";
  if (sale.status === "completed") return "completed";
  return "pending";
}

/** i18n key for the status badge (`t(key)`). */
export function saleStatusLabelKey(sale: SaleStatusLike): SaleStatusLabelKey {
  if (isSaleVoided(sale)) return "voided";
  if (sale.status === "completed") return "paid";
  if (sale.status === "partial") return "partial";
  return "pending";
}

/** Whether to show a collectible Due amount (never for voided sales). */
export function shouldShowSaleDueAmount(sale: SaleStatusLike): boolean {
  if (isSaleVoided(sale)) return false;
  return Number(sale.remainingAmount) > 0;
}

/** Collectible remaining for customer/balance totals (voided → 0). */
export function collectibleRemainingAmount(sale: SaleStatusLike): number {
  if (!shouldShowSaleDueAmount(sale)) return 0;
  const n = Number(sale.remainingAmount ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Sum collectible dues across sales (excludes voided). */
export function sumCollectibleRemainingAmounts(sales: SaleStatusLike[]): number {
  return sales.reduce((sum, sale) => sum + collectibleRemainingAmount(sale), 0);
}

/** Sale-linked historical bill enriched by GET /bills (linkedSale*). */
export type SaleLinkedBillLike = {
  linkedSaleVoided?: boolean | null;
  linkedSaleStatus?: string | null;
  linked_sale_voided?: boolean | null;
  linked_sale_status?: string | null;
};

export function isSaleLinkedBillVoided(bill: SaleLinkedBillLike): boolean {
  if (bill.linkedSaleVoided === true || bill.linked_sale_voided === true) return true;
  return isSaleVoided({
    status: bill.linkedSaleStatus ?? bill.linked_sale_status ?? null,
  });
}
