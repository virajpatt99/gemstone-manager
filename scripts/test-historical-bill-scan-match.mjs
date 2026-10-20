/**
 * Shuffled upload order must not attach a scan to the wrong historical bill.
 * Run: npm exec --prefix scripts tsx -- scripts/test-historical-bill-scan-match.mjs
 */
import { matchHistoricalScan, billNumberTokens } from "../artifacts/api-server/src/lib/historicalBillScanMatch.ts";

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

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll historical scan match checks passed");
