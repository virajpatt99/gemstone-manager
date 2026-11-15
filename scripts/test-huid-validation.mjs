/**
 * HUID normalize/validate + invoice/CSV wiring (no DB).
 * Run: node --experimental-strip-types scripts/test-huid-validation.mjs
 * Or via tsx for jewelry-shop imports.
 */
import { normalizeHuid, validateHuidInput } from "../artifacts/api-server/src/lib/huid.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check("normalize_empty", normalizeHuid("") === null);
check("normalize_whitespace", normalizeHuid("  ") === null);
check("normalize_upper", normalizeHuid("ab12cd") === "AB12CD");
check("leading_zeroes_kept", normalizeHuid("00123") === "00123");
check("validate_ok", validateHuidInput("AB12CD") === null);
check("validate_optional", validateHuidInput(null) === null);
check("validate_bad_chars", validateHuidInput("AB 12") != null);
check("validate_too_long", validateHuidInput("A".repeat(40)) != null);

const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
check("sale_persists_huid", salesRoute.includes("huid: lineHuid"));
check("sale_updates_product_huid", salesRoute.includes("productPatch.huid = lineHuid"));
check("sale_validates_huid", salesRoute.includes("validateHuidInput"));
check("sale_active_huid_assert", salesRoute.includes("assertActiveHuidAvailable"));

const newSale = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
const customerSheet = readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/CustomerSelectSheet.tsx"), "utf8");
check("bill_ui_huid_field", newSale.includes("huidField") && newSale.includes("huid:"));
// Customer create moved out of sales/new.tsx. City is still its own field on the sheet
// and on the invoice snapshot. The old `newCustCity` expression is not a current regression.
check(
  "bill_ui_city_persisted",
  customerSheet.includes("city: newCity.trim() || undefined") && newSale.includes("city: selectedCustomer?.city"),
);
check(
  "bill_ui_not_address_for_city",
  !newSale.includes("address: newCustCity.trim()") && !customerSheet.includes("address: newCity"),
);

const gst = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/gst-invoice.ts"), "utf8");
check("invoice_city_only", gst.includes("cityOnly") && gst.includes("never fall back to address"));
check(
  "invoice_huid_under_gstin_block",
  gst.includes("renderLineHuidList") && gst.includes("inv-huid-block") && !gst.includes("· HUID ${huid}"),
);

const csv = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/wePrintLabelsCsvExport.ts"), "utf8");
check("csv_huid_column", csv.includes('"HUID"') && csv.includes("wePrintHuid"));
check("csv_weight_formatter", csv.includes("formatWePrintCsvWeight"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll HUID validation checks passed");
