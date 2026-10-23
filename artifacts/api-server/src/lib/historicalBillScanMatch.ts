/**
 * Deterministic historical-bill ↔ scan filename matching.
 * Never pairs by array index, upload order, or a bare page number.
 *
 * One file per bill: historical_bills.file_url stores a single scan. A later page of the
 * same bill is refused before upload so the existing file stays and no storage object is
 * left unreferenced. Ambiguous names are refused. Confirmed relink copies one unique open
 * PDF onto an empty excel row inside a transaction, writes an audit row, then deletes the
 * PDF-only row. It does not run by itself and does not replace a file_url that is already set.
 *
 * A future multi-page design can add a new historical_bill_pages table
 * (bill_id, page_index, file_url, scan_file_name) with CREATE TABLE IF NOT EXISTS.
 * Leave file_url as page 1. Do not rewrite or null existing file_url values.
 */

export type HistoricalScanCandidate = {
  id: number;
  recordId?: string | null;
  billNumber?: string | null;
  year?: number | null;
  /** Expected scan basename from the Excel Scan_File column (no path). */
  scanFileName?: string | null;
  fileUrl?: string | null;
};

export type ScanMatchResult =
  | { status: "matched"; id: number; matchedOn: "recordId" | "scanFileName" | "billNumberAndYear" }
  | { status: "ambiguous"; reason: string; candidateIds: number[] }
  | { status: "unmatched"; reason: string };

const RECORD_ID_RE = /\b([A-Za-z]\d{4}-\d{3,})\b/g;
const PAGE_TOKEN_RE = /(?:^|[_\-\s])page[_\-\s]*(\d+)\b/gi;

export function scanBasename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  return base.replace(/\.[^.]+$/, "").trim();
}

function norm(value: string | null | undefined): string {
  return String(value ?? "").trim().toLowerCase();
}

/** Number tokens that are not page indexes (e.g. ignore the "1" in page_1). */
export function billNumberTokens(filename: string): string[] {
  const stem = scanBasename(filename);
  const pageNums = new Set<string>();
  for (const m of stem.matchAll(PAGE_TOKEN_RE)) {
    pageNums.add(m[1]);
    pageNums.add(String(parseInt(m[1], 10)));
  }
  const tokens = stem.match(/\d+/g) ?? [];
  return tokens.filter((tok) => {
    if (pageNums.has(tok)) return false;
    // A 1–2 digit token that is only a page index leftover is already filtered.
    return true;
  });
}

export function recordIdsInFilename(filename: string): string[] {
  const stem = scanBasename(filename);
  return [...stem.matchAll(RECORD_ID_RE)].map((m) => m[1].toUpperCase());
}

function yearInFilename(filename: string): number | null {
  const m = scanBasename(filename).match(/(?:^|[^0-9])((?:19|20)\d{2})(?=[^0-9]|$)/);
  return m ? parseInt(m[1], 10) : null;
}

function uniqueIds(rows: HistoricalScanCandidate[]): number[] {
  return [...new Set(rows.map((r) => r.id))];
}

const EXCEL_HEADER_ALIASES: Record<string, string[]> = {
  recordId: ["record id", "record_id", "sr no", "sr.", "no.", "id", "sno"],
  scanFileName: ["scan file", "scan_file", "scan filename", "filename", "file name", "pdf file", "scan"],
  billNumber: ["bill number", "bill no", "bill_number", "bill_no", "invoice", "invoice no", "invoice number"],
  billDate: ["bill date", "date", "bill_date", "invoice date"],
  customerName: ["customer name", "customer", "name", "party name", "client"],
  customerMobile: ["contact", "mobile", "phone", "contact number", "mobile number", "contact no", "phone no"],
  city: ["city", "location", "place"],
  item: ["item", "product", "description", "particulars", "item name"],
  quantity: ["quantity", "qty", "pcs", "pieces"],
  weight: ["weight", "wt", "gross weight", "net weight"],
  gstAmount: ["gst", "gst amount", "tax", "tax amount"],
  finalAmount: ["final amount", "amount", "total", "total amount", "net amount", "value"],
};

function excelHeaderKey(value: string): string {
  return value.toLowerCase().trim().replace(/[\s_]+/g, " ");
}

/** Map Excel headers to fields. Short names such as "id" match only the whole header. */
export function mapHistoricalExcelHeaders(headers: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const claimed = new Set<string>();
  const fields = Object.keys(EXCEL_HEADER_ALIASES);

  for (const header of headers) {
    const key = excelHeaderKey(header);
    if (!key) continue;
    for (const field of fields) {
      if (map[field]) continue;
      const names = EXCEL_HEADER_ALIASES[field].map(excelHeaderKey);
      if (names.some((name) => name === key)) {
        map[field] = header;
        claimed.add(header);
        break;
      }
    }
  }

  for (const header of headers) {
    if (claimed.has(header)) continue;
    const key = excelHeaderKey(header);
    for (const field of fields) {
      if (map[field]) continue;
      const names = EXCEL_HEADER_ALIASES[field].map(excelHeaderKey).filter((name) => name.length >= 5);
      if (names.some((name) => key.includes(name))) {
        map[field] = header;
        claimed.add(header);
        break;
      }
    }
  }
  return map;
}

/**
 * Excel Scan_File to write onto an existing row.
 * A saved name is kept. An empty incoming cell does not clear it.
 */
export function excelScanNameBackfill(
  existingScanFileName: string | null | undefined,
  incomingScanFileName: string | null | undefined,
): string | null {
  const incoming = String(incomingScanFileName ?? "").trim();
  if (!incoming) return null;
  if (String(existingScanFileName ?? "").trim()) return null;
  return incoming;
}

export type ScanNameProposal = { recordId: string; scanFileName: string };
export type StoredScanNameRow = { id: number; recordId?: string | null; scanFileName?: string | null };

export type ScanNameBackfillPlan = {
  candidates: number;
  eligible: Array<{ id: number; recordId: string; scanFileName: string }>;
  alreadyNamed: Array<{ id: number; recordId: string; scanFileName: string }>;
  ambiguousRecordIds: string[];
  missingRecordIds: string[];
};

/**
 * Decide which empty scan names may be filled. Does not write.
 * A duplicate Record ID is skipped entirely. A saved name is left as it is.
 */
export function planScanNameBackfill(
  stored: readonly StoredScanNameRow[],
  proposals: readonly ScanNameProposal[],
): ScanNameBackfillPlan {
  const byRecord = new Map<string, StoredScanNameRow | "ambiguous">();
  for (const row of stored) {
    const recordId = String(row.recordId ?? "").trim();
    if (!recordId) continue;
    if (byRecord.has(recordId)) byRecord.set(recordId, "ambiguous");
    else byRecord.set(recordId, row);
  }
  const eligible: ScanNameBackfillPlan["eligible"] = [];
  const alreadyNamed: ScanNameBackfillPlan["alreadyNamed"] = [];
  const ambiguousRecordIds: string[] = [];
  const missingRecordIds: string[] = [];
  const seen = new Set<string>();
  for (const proposal of proposals) {
    const recordId = proposal.recordId.trim();
    const scanFileName = proposal.scanFileName.trim();
    if (!recordId || !scanFileName || seen.has(recordId)) continue;
    seen.add(recordId);
    const existing = byRecord.get(recordId);
    if (!existing) {
      missingRecordIds.push(recordId);
      continue;
    }
    if (existing === "ambiguous") {
      ambiguousRecordIds.push(recordId);
      continue;
    }
    const nextName = excelScanNameBackfill(existing.scanFileName, scanFileName);
    if (!nextName) {
      alreadyNamed.push({
        id: existing.id,
        recordId,
        scanFileName: String(existing.scanFileName ?? "").trim(),
      });
      continue;
    }
    eligible.push({ id: existing.id, recordId, scanFileName: nextName });
  }
  return {
    candidates: seen.size,
    eligible,
    alreadyNamed,
    ambiguousRecordIds,
    missingRecordIds,
  };
}

/** Drop a trailing page index so page_1 and page_2 of one bill share a family. */
export function scanFamilyKey(filename: string): string {
  return norm(scanBasename(filename)).replace(/(?:^|[_\-\s])page[_\-\s]*\d+$/i, "").replace(/[_\-\s]+$/g, "");
}

/**
 * Pick the excel/historical row a newly uploaded scan belongs to.
 * Open rows (no file yet) are preferred. Already-linked rows are not stolen.
 */
export function matchHistoricalScan(
  filename: string,
  rows: HistoricalScanCandidate[],
): ScanMatchResult {
  const open = rows.filter((r) => !r.fileUrl);
  // Bill-number fallback may only use rows that still have no scan.
  const pool = open;
  const stem = norm(scanBasename(filename));
  const family = scanFamilyKey(filename);

  const byScanName = rows.filter((r) => {
    const expected = norm(scanBasename(r.scanFileName ?? ""));
    if (!expected) return false;
    return expected === stem || (family.length > 0 && scanFamilyKey(r.scanFileName ?? "") === family);
  });
  const openByScan = byScanName.filter((r) => !r.fileUrl);
  if (openByScan.length === 1) return { status: "matched", id: openByScan[0].id, matchedOn: "scanFileName" };
  if (openByScan.length > 1) {
    return { status: "ambiguous", reason: "Multiple records share this scan filename", candidateIds: uniqueIds(openByScan) };
  }
  if (byScanName.length > 0) {
    return {
      status: "unmatched",
      reason: "This scan family is already linked; additional pages are not attached automatically",
    };
  }

  const wantedIds = recordIdsInFilename(filename);
  if (wantedIds.length > 0) {
    const byRecord = pool.filter((r) => wantedIds.includes(norm(r.recordId).toUpperCase()));
    if (byRecord.length === 1) return { status: "matched", id: byRecord[0].id, matchedOn: "recordId" };
    if (byRecord.length > 1) {
      return { status: "ambiguous", reason: "Record id matches more than one open bill", candidateIds: uniqueIds(byRecord) };
    }
    return { status: "unmatched", reason: "Record id in filename does not match an open bill" };
  }

  const tokens = billNumberTokens(filename);
  const year = yearInFilename(filename);
  if (tokens.length === 0) {
    return { status: "unmatched", reason: "Filename has no bill number or record id" };
  }

  const byBill = pool.filter((r) => {
    const bill = String(r.billNumber ?? "").trim();
    if (!bill) return false;
    const billHit = tokens.some((tok) => tok === bill || tok === bill.replace(/^0+/, "") || bill === tok.replace(/^0+/, ""));
    if (!billHit) return false;
    if (year != null && r.year != null && Number(r.year) !== year) return false;
    // Without a year in the filename, a bare bill number is only safe when unique across all years.
    return true;
  });
  if (byBill.length === 1) return { status: "matched", id: byBill[0].id, matchedOn: "billNumberAndYear" };
  if (byBill.length > 1) {
    return {
      status: "ambiguous",
      reason: "Bill number matches more than one record; refusing to guess",
      candidateIds: uniqueIds(byBill),
    };
  }
  return { status: "unmatched", reason: "No unique bill number and year match" };
}
