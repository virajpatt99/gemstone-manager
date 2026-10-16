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

/**
 * Validate optional HUID. Returns error message or null when valid (including omitted).
 */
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
