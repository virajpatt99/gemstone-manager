export const STOCK_REASON_MIN_LENGTH = 3;

export function isStockReasonValid(reason: string): boolean {
  return reason.trim().length >= STOCK_REASON_MIN_LENGTH;
}

export function stockReasonFieldError(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length === 0) return "required";
  if (trimmed.length < STOCK_REASON_MIN_LENGTH) return "tooShort";
  return null;
}
