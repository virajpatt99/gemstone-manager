/**
 * Layout/interaction contract for CustomerSelectSheet (mobile bottom sheet).
 * No browser; asserts source structure used by sales + custom-order flows.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const sheetPath = path.join(root, "artifacts/jewelry-shop/src/components/CustomerSelectSheet.tsx");
const salePath = path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx");
const coNewPath = path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/new.tsx");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const sheet = readFileSync(sheetPath, "utf8");
const sale = readFileSync(salePath, "utf8");
const coNew = readFileSync(coNewPath, "utf8");

check("sheet_above_bottom_nav_z", sheet.includes("z-[60]"));
check("sheet_uses_modal_footer_nav_pad", sheet.includes("MODAL_FOOTER_ABOVE_NAV_CLASS"));
check("sheet_scroll_min_h0", sheet.includes("min-h-0") && sheet.includes("overflow-y-auto"));
check("sheet_empty_state", sheet.includes("noCustomersYet"));
check("sheet_search_testid", sheet.includes('data-testid="customer-select-sheet"'));
check("sheet_list_testid", sheet.includes('data-testid="customer-select-list"'));
check("sheet_new_customer_toggle", sheet.includes("newCustomer") && sheet.includes("addAndSelectCustomer"));
check("sheet_backdrop_closes", sheet.includes("e.target === e.currentTarget"));

check("sale_uses_shared_sheet", sale.includes("CustomerSelectSheet") && sale.includes("showCustomerPicker"));
check("sale_no_legacy_z50_picker", !sale.includes("searchCustomerTitle") || !sale.includes("max-h-[80vh] flex flex-col\">"));
check("sale_removed_inline_z50_overlay", !sale.includes('className="fixed inset-0 bg-black/60 flex items-end z-50"') || sale.includes("showWorkerPicker"));
// Worker picker may still be z-50; customer must not use the old 80vh sheet block
check("sale_no_old_customer_maxh80", !sale.includes("max-h-[80vh] flex flex-col"));

check("custom_order_new_uses_sheet", coNew.includes("CustomerSelectSheet"));

const productSheet = readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/SaleAddProductSheet.tsx"), "utf8");
check("product_sheet_also_z60", productSheet.includes("z-[60]"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll customer-select sheet layout checks passed");
