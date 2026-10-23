/**
 * Shuffled upload order must not attach a scan to the wrong historical bill.
 * Run: npm exec --prefix scripts tsx -- scripts/test-historical-bill-scan-match.mjs
 */
import { matchHistoricalScan, billNumberTokens, excelScanNameBackfill, mapHistoricalExcelHeaders, planScanNameBackfill } from "../artifacts/api-server/src/lib/historicalBillScanMatch.ts";
import { HISTORICAL_SCAN_FILENAME_PROPOSALS } from "./reports/historical-scan-filename-proposals.mjs";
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
  const headers = ["Record_ID", "Bill_Date", "Original_Bill_No", "Scan_File", "Customer_Name", "City", "Contact"];
  const mapped = mapHistoricalExcelHeaders(headers);
  check("screenshot headers keep scan file", mapped.scanFileName === "Scan_File" && mapped.recordId === "Record_ID");
  check("screenshot original bill no is the bill number", mapped.billNumber === "Original_Bill_No");
  check("screenshot date customer city contact", mapped.billDate === "Bill_Date" && mapped.customerName === "Customer_Name" && mapped.city === "City" && mapped.customerMobile === "Contact");
}
{
  const page1 = billNumberTokens("JAN_Bill_020_page_1");
  check("2018 page 1 is not bill 1", !page1.includes("1") && page1.includes("020"));
  const page14 = billNumberTokens("MAY_Bill_056_page_14");
  check("2018 page 14 is not bill 14", !page14.includes("14") && page14.includes("056"));
  const bill20 = { id: 20, recordId: "S2018-0001", billNumber: "20", year: 2018, scanFileName: "JAN_Bill_020_page_1", fileUrl: null };
  const bill1 = { id: 1, recordId: "S2017-0001", billNumber: "1", year: 2017, scanFileName: "JULY_Bill_001_page_1", fileUrl: null };
  const bill14 = { id: 14, recordId: "S2018-0014", billNumber: "14", year: 2018, scanFileName: null, fileUrl: null };
  const bill56 = { id: 56, recordId: "S2018-0014", billNumber: "56", year: 2018, scanFileName: "MAY_Bill_056_page_14", fileUrl: null };
  const byName = matchHistoricalScan("JAN_Bill_020_page_1.pdf", [bill1, bill20]);
  check("exact 2018 scan name is bill 20", byName.status === "matched" && byName.id === 20 && byName.matchedOn === "scanFileName", JSON.stringify(byName));
  const pageIsNotBill = matchHistoricalScan("MAY_Bill_056_page_14.pdf", [bill14, bill56]);
  check("page 14 does not select bill 14", pageIsNotBill.status === "matched" && pageIsNotBill.id === 56, JSON.stringify(pageIsNotBill));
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
  const i18n = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/i18n.ts"), "utf8");
  const bills = readFileSync(path.join(root, "artifacts/api-server/src/routes/bills.ts"), "utf8");
  check("bill details shows saved scan file", detail.includes("bill.scanFileName") && detail.includes('t("scanFile")'));
  check("missing name is separate from the uploaded document", detail.includes('t("scanFileMissing")') && detail.includes('t("scanDocument")'));
  check("warning does not say the excel file lacked a name", i18n.includes("Excel filename is not stored on this bill yet") && !i18n.includes("Scan file was not saved with this record"));
  check("backfill writes only the scan name", bills.includes(".set({ scanFileName: item.scanFileName })") && bills.includes("planScanNameBackfill") && !bills.includes("fileUrl: item"));
}

{
  const byId = new Map(HISTORICAL_SCAN_FILENAME_PROPOSALS.map((row) => [row.recordId, row.scanFileName]));
  check("proposal count is the visible 2017-2024 rows", HISTORICAL_SCAN_FILENAME_PROPOSALS.length === 213 && byId.size === 213);
  check("proposal keeps the three verified examples", byId.get("S2018-0001") === "JAN_Bill_020_page_1" && byId.get("S2018-0014") === "MAY_Bill_056_page_14" && byId.get("S2023-0016") === "JUL_Bill_010_page_17");
  check("proposal does not invent the 2025 filename", ![...byId.values()].includes("DEC_BILL_010_PAGE_21"));
  const stored = [
    { id: 11, recordId: "S2018-0001", scanFileName: null },
    { id: 14, recordId: "S2018-0014", scanFileName: "MAY_Bill_056_page_14" },
    { id: 16, recordId: "S2023-0016", scanFileName: "" },
    { id: 17, recordId: "S2023-0016", scanFileName: null },
  ];
  const plan = planScanNameBackfill(stored, HISTORICAL_SCAN_FILENAME_PROPOSALS);
  check("empty unique name is eligible", plan.eligible.some((row) => row.recordId === "S2018-0001" && row.scanFileName === "JAN_Bill_020_page_1"));
  check("saved name is not replaced", plan.alreadyNamed.some((row) => row.recordId === "S2018-0014") && !plan.eligible.some((row) => row.recordId === "S2018-0014"));
  check("duplicate record id is skipped", plan.ambiguousRecordIds.includes("S2023-0016") && !plan.eligible.some((row) => row.recordId === "S2023-0016"));
  check("unknown record ids are not invented", plan.missingRecordIds.includes("S2017-0001") && plan.eligible.length === 1);
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll historical scan match checks passed");
