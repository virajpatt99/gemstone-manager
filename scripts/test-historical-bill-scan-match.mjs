/**
 * Shuffled upload order must not attach a scan to the wrong historical bill.
 * Run: npm exec --prefix scripts tsx -- scripts/test-historical-bill-scan-match.mjs
 */
import { matchHistoricalScan, billNumberTokens, excelScanNameBackfill, mapHistoricalExcelHeaders } from "../artifacts/api-server/src/lib/historicalBillScanMatch.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const july = {
  id: 11,
  recordId: "S2017-0001",
  billNumber: "001",
  year: 2017,
  scanFileName: "JULY_Bill_001_page_1",
  fileUrl: null,
};
const other = {
  id: 22,
  recordId: "S2018-0001",
  billNumber: "1",
  year: 2018,
  scanFileName: "AUG_Bill_001_page_1",
  fileUrl: null,
};

check("page token ignored", !billNumberTokens("JULY_Bill_001_page_1").includes("1"));
check("bill token kept", billNumberTokens("JULY_Bill_001_page_1").includes("001"));

{
  const shuffled = [other, july];
  const hit = matchHistoricalScan("JULY_Bill_001_page_1.pdf", shuffled);
  check("scan filename wins despite order", hit.status === "matched" && hit.id === 11, JSON.stringify(hit));
}
{
  const hit = matchHistoricalScan("scan-S2017-0001.jpg", [other, july]);
  check("record id in filename", hit.status === "matched" && hit.id === 11 && hit.matchedOn === "recordId");
}
{
  const a = { id: 1, recordId: "A", billNumber: "1", year: 2017, scanFileName: null, fileUrl: null };
  const b = { id: 2, recordId: "B", billNumber: "1", year: 2018, scanFileName: null, fileUrl: null };
  const hit = matchHistoricalScan("page_1.png", [a, b]);
  check("page-only filename does not attach", hit.status !== "matched", JSON.stringify(hit));
}
{
  const a = { id: 1, recordId: "A", billNumber: "12", year: 2017, scanFileName: null, fileUrl: null };
  const b = { id: 2, recordId: "B", billNumber: "12", year: 2019, scanFileName: null, fileUrl: null };
  const hit = matchHistoricalScan("bill_12.pdf", [b, a]);
  check("ambiguous bare bill number refused", hit.status === "ambiguous", JSON.stringify(hit));
}
{
  const a = { id: 1, recordId: "A", billNumber: "12", year: 2017, scanFileName: null, fileUrl: null };
  const b = { id: 2, recordId: "B", billNumber: "12", year: 2019, scanFileName: null, fileUrl: null };
  const hit = matchHistoricalScan("2017_bill_12.pdf", [b, a]);
  check("year plus bill number unique", hit.status === "matched" && hit.id === 1, JSON.stringify(hit));
}
{
  const taken = { ...july, fileUrl: "/api/storage/bills/x" };
  const otherOpen = { id: 99, recordId: "S2016-0001", billNumber: "001", year: 2016, scanFileName: null, fileUrl: null };
  const hit = matchHistoricalScan("JULY_Bill_001_page_2.pdf", [otherOpen, taken]);
  check(
    "second page does not attach to a different open bill",
    hit.status === "unmatched" && String(hit.reason).includes("already linked"),
    JSON.stringify(hit),
  );
}
{
  const hit = matchHistoricalScan("page_1.pdf", [july, other]);
  check("page number alone never matches", hit.status === "unmatched", JSON.stringify(hit));
}

const decScan = "DEC_BILL_010_PAGE_21";
const decTokens = billNumberTokens(decScan);
check("page 21 is not a bill token", !decTokens.includes("21") && !decTokens.includes("021"));
check("bill 010 is kept", decTokens.includes("010"));

{
  const exact = {
    id: 21,
    recordId: "S2025-0021",
    billNumber: "10",
    year: 2025,
    scanFileName: decScan,
    fileUrl: null,
  };
  const pageAsBill = {
    id: 99,
    recordId: "S2025-0099",
    billNumber: "21",
    year: 2025,
    scanFileName: "DEC_BILL_021_PAGE_1",
    fileUrl: null,
  };
  const hit = matchHistoricalScan(`${decScan}.pdf`, [pageAsBill, exact]);
  check("exact scan name beats page number", hit.status === "matched" && hit.id === 21 && hit.matchedOn === "scanFileName", JSON.stringify(hit));
}
{
  const bill10a = { id: 1, recordId: "S2017-0010", billNumber: "10", year: 2017, scanFileName: null, fileUrl: null };
  const bill10b = { id: 2, recordId: "S2025-0021", billNumber: "10", year: 2025, scanFileName: null, fileUrl: null };
  const bill21 = { id: 3, recordId: "S2025-0099", billNumber: "21", year: 2025, scanFileName: null, fileUrl: null };
  const hit = matchHistoricalScan(`${decScan}.jpg`, [bill21, bill10b, bill10a]);
  check("page filename without saved scan name is ambiguous", hit.status === "ambiguous", JSON.stringify(hit));
  check("customer name is not a match key", matchHistoricalScan("Malde Dana Bamaniya.pdf", [bill10b]).status === "unmatched");
}

{
  const headers = ["Scan_File", "Record ID", "Bill Number", "Customer Name"];
  const mapped = mapHistoricalExcelHeaders(headers);
  check("scan file header is not the record id", mapped.scanFileName === "Scan_File" && mapped.recordId === "Record ID");
  check("saved scan name is not replaced", excelScanNameBackfill("DEC_BILL_010_PAGE_21", "OTHER") === null);
  check("empty scan name can be filled", excelScanNameBackfill("", decScan) === decScan);
  check("blank incoming scan name does not clear", excelScanNameBackfill(decScan, "  ") === null);
}

{
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const detail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/bills/detail.tsx"), "utf8");
  const bills = readFileSync(path.join(root, "artifacts/api-server/src/routes/bills.ts"), "utf8");
  check("bill details shows saved scan file", detail.includes("bill.scanFileName") && detail.includes('t("scanFile")'));
  check("backfill writes only the scan name", bills.includes(".set({ scanFileName: nextName })") && !bills.includes("scanFileName: nextName, fileUrl"));
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll historical scan match checks passed");
