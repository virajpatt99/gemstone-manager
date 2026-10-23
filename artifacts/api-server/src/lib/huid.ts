/** Optional Hallmark Unique Identification number entered at bill time / stored on product. */

const HUID_MAX_LEN = 32;
const HUID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\-]*$/;

/**
 * Normalize optional HUID input. Empty/whitespace → null.
 * Does not invent values or derive from barcodes.
 */
export function normalizeHuid(raw: unknown): string | null {
  if (raw == null) return null;
  const trimmed = String(raw).trim().toUpperCase();
  if (!trimmed) return null;
  return trimmed;
}

/** A stored HUID identifies one piece. Quantity above 1 would treat it as bulk stock. */
export function huidPieceQuantityError(huid: string | null, quantity: number): string | null {
  if (huid && quantity > 1) {
    return "A HUID piece is one item. Quantity must be 1. Create a separate product for each HUID.";
  }
  return null;
}

/** Validate optional HUID. Returns an error message, or null when the value is valid or omitted. */
export function validateHuidInput(raw: unknown): string | null {
  if (raw == null || String(raw).trim() === "") return null;
  const normalized = normalizeHuid(raw);
  if (!normalized) return null;
  if (normalized.length > HUID_MAX_LEN) {
    return `HUID must be at most ${HUID_MAX_LEN} characters`;
  }
  if (!HUID_PATTERN.test(normalized)) {
    return "HUID may contain only letters, digits, and hyphens";
  }
  return null;
}
