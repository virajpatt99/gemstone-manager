/** Approved invoice numbering policy (physical book floors + per-metal books). */

/** @deprecated Shared sales floor before Gold/Silver split — prefer SALE_GOLD / SALE_SILVER floors. */
export const SALE_INVOICE_PHYSICAL_FLOOR = 27;
/** @deprecated */
export const SALE_INVOICE_HISTORICAL_START = SALE_INVOICE_PHYSICAL_FLOOR + 1; // 28

/** @deprecated Shared purchase floor — prefer PURCHASE_GOLD / PURCHASE_SILVER floors. */
export const PURCHASE_PHYSICAL_FLOOR = 8;
/** @deprecated */
export const PURCHASE_HISTORICAL_START = PURCHASE_PHYSICAL_FLOOR + 1; // 9

/** Phase 1 per-book counter floors (last_value before next allocate). */
export const SALE_GOLD_COUNTER_FLOOR = 30; // next MLJ-031
export const SALE_SILVER_COUNTER_FLOOR = 9; // next MLJ-010
export const PURCHASE_GOLD_COUNTER_FLOOR = 43; // next PUR-044 (after PUR-043 assigned)
export const PURCHASE_SILVER_COUNTER_FLOOR = 1; // next PUR-002

export const SALE_INVOICE_NAMESPACE_GOLD = "MLJ:GOLD";
export const SALE_INVOICE_NAMESPACE_SILVER = "MLJ:SILVER";
export const PURCHASE_NAMESPACE_GOLD = "PUR:GOLD";
export const PURCHASE_NAMESPACE_SILVER = "PUR:SILVER";

export function formatSaleInvoice(seq) {
  return `MLJ-${String(Math.max(1, seq)).padStart(3, "0")}`;
}

export function formatPurchaseNumber(seq) {
  return `PUR-${String(Math.max(1, seq)).padStart(3, "0")}`;
}

/**
 * Counter last_value after historical remap of `count` rows.
 * Controlled remapping workflow only — never used by normal startup seeds.
 */
export function recommendedCounterAfterHistorical(physicalFloor, historicalCount) {
  const n = Math.max(0, Math.floor(Number(historicalCount) || 0));
  return physicalFloor + n;
}

/** Never-decrease seed: GREATEST(floor, maxExisting, existingLastValue). */
export function startupBookCounterSeed({
  floor = 0,
  maxExistingSequence = 0,
  existingLastValue = 0,
} = {}) {
  const f = Math.max(0, Math.floor(Number(floor) || 0));
  const maxSeq = Math.max(0, Math.floor(Number(maxExistingSequence) || 0));
  const current = Math.max(0, Math.floor(Number(existingLastValue) || 0));
  return Math.max(f, maxSeq, current);
}

/** Include legacy NULL-book max so new book allocations never reuse unbooked numbers. */
export function startupBookCounterSeedWithLegacy({
  floor = 0,
  maxBookSequence = 0,
  maxLegacyNullBookSequence = 0,
  existingLastValue = 0,
} = {}) {
  return startupBookCounterSeed({
    floor,
    maxExistingSequence: Math.max(
      Math.max(0, Math.floor(Number(maxBookSequence) || 0)),
      Math.max(0, Math.floor(Number(maxLegacyNullBookSequence) || 0)),
    ),
    existingLastValue,
  });
}

/**
 * @deprecated Shared MLJ seed — Phase 1 uses per-book startupBookCounterSeed.
 */
export function startupSaleInvoiceCounterSeed({
  maxExistingMljSequence = 0,
  existingLastValue = 0,
} = {}) {
  return startupBookCounterSeed({
    floor: SALE_INVOICE_PHYSICAL_FLOOR,
    maxExistingSequence: maxExistingMljSequence,
    existingLastValue,
  });
}

/** Next invoice sequence after a seeded last_value (allocator increments then returns). */
export function nextSaleInvoiceSequenceAfterSeed(lastValue) {
  return Math.max(0, Math.floor(Number(lastValue) || 0)) + 1;
}
