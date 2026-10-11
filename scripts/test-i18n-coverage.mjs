/**
 * Regression: all en/gu/hi keys present; report labels resolve; no raw key for core report UI strings.
 */
import {
  translations,
  t,
  assertTranslationParity,
  inventoryColumnLabel,
} from "../artifacts/jewelry-shop/src/lib/i18n.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const reportKeys = [
  "reportsTitle",
  "reportTabSales",
  "reportTabInventory",
  "todayLabel",
  "thisMonth",
  "daily",
  "monthly",
  "yearly",
  "goldMetal",
  "silverMetal",
  "diamond",
  "revenue",
  "billsCount",
  "purchases",
  "purchaseDetails",
  "noExchangesYet",
  "salesBills",
  "purchaseBills",
  "searchBillsPlaceholder",
  "allMetals",
];

for (const key of reportKeys) {
  for (const lang of ["en", "gu", "hi"]) {
    const label = t(lang, key);
    check(`t_${lang}_${key}`, label !== key && label.length > 0, label);
  }
}

const missing = assertTranslationParity();
check("gu_hi_parity", missing.length === 0, missing.slice(0, 5).join(", "));

check("inv_col_sr_no_en", inventoryColumnLabel("en", "sr_no") === "Sr. No.");
check("inv_col_barcode_gu", inventoryColumnLabel("gu", "barcode").includes("બારકોડ"));
check("inv_col_unknown_fallback", inventoryColumnLabel("en", "custom_field_xyz") === "custom field xyz");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll i18n coverage checks passed");
