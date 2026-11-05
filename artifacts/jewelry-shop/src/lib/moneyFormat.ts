/**
 * Display-only money helpers. Storage and pricing stay at 2 decimal places;
 * UI/print amounts round half-up to whole rupees.
 */

/** Half-up to nearest rupee for display (preserves sign). */
export function roundRupeesHalfUp(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value >= 0 ? Math.round(value) : -Math.round(-value);
}

/** ₹ display with whole rupees (en-IN grouping). */
export function formatRupees(value: number | string | null | undefined): string {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  const rounded = roundRupeesHalfUp(Number.isFinite(n) ? n : 0);
  return "₹" + rounded.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

/** Same as formatRupees without the ₹ prefix. */
export function formatRupeesPlain(value: number | string | null | undefined): string {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  const rounded = roundRupeesHalfUp(Number.isFinite(n) ? n : 0);
  return rounded.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}
