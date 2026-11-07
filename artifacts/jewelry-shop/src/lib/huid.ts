/** Client-side HUID helpers — mirrors server rules in api-server/src/lib/huid.ts */

const HUID_MAX_LEN = 32;
const HUID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\-]*$/;

export function normalizeHuid(raw: unknown): string | null {
  if (raw == null) return null;
  const trimmed = String(raw).trim().toUpperCase();
  if (!trimmed) return null;
  return trimmed;
}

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

/** Duplicate non-empty HUID within one bill (normalized). */
export function findDuplicateHuidInBill(rawHuids: unknown[]): string | null {
  const seen = new Set<string>();
  for (const raw of rawHuids) {
    const h = normalizeHuid(raw);
    if (!h) continue;
    if (seen.has(h)) return h;
    seen.add(h);
  }
  return null;
}
