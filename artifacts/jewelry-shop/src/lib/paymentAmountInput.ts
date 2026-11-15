/** Frontend mirror of API payment-amount presence rules (blank ≠ zero). */

export function isPaymentAmountProvided(raw: string | null | undefined): boolean {
  return String(raw ?? "").trim() !== "";
}

export function parsePaymentAmountInput(
  raw: string | null | undefined,
): { ok: true; value: number } | { ok: false; error: "required" | "invalid" | "negative" } {
  if (!isPaymentAmountProvided(raw)) return { ok: false, error: "required" };
  const n = parseFloat(String(raw).trim());
  if (!Number.isFinite(n)) return { ok: false, error: "invalid" };
  if (n < 0) return { ok: false, error: "negative" };
  return { ok: true, value: n };
}
