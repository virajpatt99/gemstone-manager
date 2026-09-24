/** Jewellery weight math — 3 decimal places (grams). */

const SCALE = 3;
const FACTOR = 10 ** SCALE;

export function roundWeight3(value: number): number {
  if (!Number.isFinite(value)) return NaN;
  return Math.round(value * FACTOR) / FACTOR;
}

export function parseWeight3(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = parseFloat(String(raw).trim());
  if (!Number.isFinite(n) || n < 0) return null;
  return roundWeight3(n);
}

export function computeWastageWeight(inputWeight: number, outputWeight: number): number {
  return roundWeight3(inputWeight - outputWeight);
}

export function computeTotalMaterialConsumption(weightPerPiece: number, quantity: number): number {
  if (quantity < 1 || weightPerPiece <= 0) return NaN;
  return roundWeight3(weightPerPiece * quantity);
}

export function lotStatusFromRemaining(remaining: number, original: number): "available" | "partially_consumed" | "consumed" {
  if (remaining <= 0) return "consumed";
  if (original > 0 && remaining < original) return "partially_consumed";
  return "available";
}

export function weightToDbString(value: number): string {
  return roundWeight3(value).toFixed(SCALE);
}
