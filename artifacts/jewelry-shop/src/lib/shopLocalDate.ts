/** Shop business calendar helpers (Asia/Kolkata). Avoid UTC toISOString().slice(0,10). */

export const SHOP_TIMEZONE = "Asia/Kolkata";

export function shopLocalYmd(date = new Date(), timeZone = SHOP_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

/** Add whole calendar days to a YYYY-MM-DD string without timezone drift. */
export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}
