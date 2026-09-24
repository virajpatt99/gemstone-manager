/** Non-negative integer pieces only (no decimals, no negatives). */
export function parseProductQuantityInput(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  return parseInt(text, 10);
}
