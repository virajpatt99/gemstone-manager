/** Approved invoice numbering policy (physical book floors). */

/** Last number already used by the physical sales bill book. */
export const SALE_INVOICE_PHYSICAL_FLOOR = 27;
/** First historical/app sale invoice sequence. */
export const SALE_INVOICE_HISTORICAL_START = SALE_INVOICE_PHYSICAL_FLOOR + 1; // 28

/** Last number reserved before app purchase sequence. */
export const PURCHASE_PHYSICAL_FLOOR = 8;
/** First historical/app purchase number sequence. */
export const PURCHASE_HISTORICAL_START = PURCHASE_PHYSICAL_FLOOR + 1; // 9

export function formatSaleInvoice(seq) {
  return `MLJ-${String(Math.max(1, seq)).padStart(3, "0")}`;
}

export function formatPurchaseNumber(seq) {
  return `PUR-${String(Math.max(1, seq)).padStart(3, "0")}`;
}

/**
 * Counter last_value after historical remap of `count` rows.
 * floor 27 + count 74 → 101 (next allocate = 102 → MLJ-102).
 * Controlled remapping workflow only — never used by normal startup step_160.
 */
export function recommendedCounterAfterHistorical(physicalFloor, historicalCount) {
  const n = Math.max(0, Math.floor(Number(historicalCount) || 0));
  return physicalFloor + n;
}

/**
 * Normal startup MLJ counter seed (mirrors step_160).
 * GREATEST(floor 27, max existing MLJ-###). Ignores null-invoice sale counts.
 * `existingLastValue` models ON CONFLICT … GREATEST(current, excluded) — never decreases.
 */
export function startupSaleInvoiceCounterSeed({
  maxExistingMljSequence = 0,
  existingLastValue = 0,
} = {}) {
  const maxMlj = Math.max(0, Math.floor(Number(maxExistingMljSequence) || 0));
  const current = Math.max(0, Math.floor(Number(existingLastValue) || 0));
  const insertValue = Math.max(SALE_INVOICE_PHYSICAL_FLOOR, maxMlj);
  return Math.max(current, insertValue);
}

/** Next invoice sequence after a seeded last_value (allocator increments then returns). */
export function nextSaleInvoiceSequenceAfterSeed(lastValue) {
  return Math.max(0, Math.floor(Number(lastValue) || 0)) + 1;
}
