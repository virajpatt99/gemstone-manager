/** Allowed payment methods (aligned with bill UI). */
export const SALE_PAYMENT_METHODS = ["cash", "upi", "bank_transfer", "card", "mixed"] as const;
export type SalePaymentMethod = (typeof SALE_PAYMENT_METHODS)[number];

export function normalizeSalePaymentMethod(raw: unknown): SalePaymentMethod | null {
  const v = String(raw ?? "").trim().toLowerCase();
  if (!v) return null;
  return (SALE_PAYMENT_METHODS as readonly string[]).includes(v) ? (v as SalePaymentMethod) : null;
}

/** Display label for payment method; legacy null → not recorded. */
export function formatPaymentMethodLabel(method: string | null | undefined): string {
  const v = method != null ? String(method).trim() : "";
  if (!v) return "Not recorded";
  return v.replace(/_/g, " ");
}
