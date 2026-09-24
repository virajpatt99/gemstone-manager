/** Format product list weight: per-piece, quantity, and total grams. */

function fmtGrams(value: number): string {
  return value.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}

export function formatProductListWeight(
  weight: string | number | null | undefined,
  quantity: number,
  t: (key: "pcSingular" | "pcs" | "weightTotalLabel") => string,
): string {
  const w = parseFloat(String(weight ?? ""));
  if (!Number.isFinite(w) || w <= 0) return "—";

  const perPc = fmtGrams(w);
  const qty = Math.max(0, Math.floor(quantity));
  if (qty === 0) return `${perPc}g/pc`;

  const total = fmtGrams(w * qty);
  const pcsLabel = qty === 1 ? t("pcSingular") : t("pcs");
  return `${perPc}g/pc · ${qty} ${pcsLabel} · ${total}g ${t("weightTotalLabel")}`;
}
