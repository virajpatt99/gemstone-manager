/**
 * Sale create payment amount rules:
 * - Missing / blank is rejected (never silently coerced to 0).
 * - Explicit 0 is allowed (pending / unpaid bill).
 * - Negatives and non-finite values rejected.
 * - Amounts above total are rejected by derivePaymentState.
 */
export type AdvancePaidParseResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

export function parseRequiredAdvancePaid(raw: unknown): AdvancePaidParseResult {
  if (raw === undefined || raw === null) {
    return { ok: false, error: "Payment amount is required" };
  }
  if (typeof raw === "string" && raw.trim() === "") {
    return { ok: false, error: "Payment amount is required" };
  }
  const n = typeof raw === "number" ? raw : parseFloat(String(raw).trim());
  if (!Number.isFinite(n)) {
    return { ok: false, error: "Invalid advance payment amount" };
  }
  if (n < 0) {
    return { ok: false, error: "Advance payment cannot be negative" };
  }
  return { ok: true, value: n };
}
