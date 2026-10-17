/**
 * Invoice / API display name for a sale line (pure — no DB).
 * Prefer the bill-time description when present so reprints stay stable if the catalog name changes.
 */
export function saleLineProductDisplayName(input: {
  description?: string | null;
  liveProductName?: string | null;
  originType?: string | null;
}): string | null {
  const lineDescription = input.description?.trim() || null;
  if (lineDescription) return lineDescription;
  return input.liveProductName?.trim() || null;
}
