/** Sale-linked historical bill index rows created from POST /sales (import_source = sale:{id}). */
const SALE_LINKED_IMPORT_RE = /^sale:(\d+)$/i;

export function isSaleLinkedHistoricalBill(bill: {
  importSource?: string | null;
  import_source?: string | null;
}): boolean {
  const src = String(bill.importSource ?? bill.import_source ?? "").trim();
  return SALE_LINKED_IMPORT_RE.test(src);
}

export function saleIdFromHistoricalBillImportSource(bill: {
  importSource?: string | null;
  import_source?: string | null;
}): number | null {
  const src = String(bill.importSource ?? bill.import_source ?? "").trim();
  const m = SALE_LINKED_IMPORT_RE.exec(src);
  if (!m) return null;
  const id = Number.parseInt(m[1], 10);
  return Number.isFinite(id) ? id : null;
}
