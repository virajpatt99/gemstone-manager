/**
 * Static checks: reports + bills book awareness (no DB).
 * Run: node scripts/test-invoice-book-reports-bills.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const reports = readFileSync(path.join(root, "artifacts/api-server/src/routes/reports.ts"), "utf8");
const reportStats = readFileSync(path.join(root, "artifacts/api-server/src/lib/reportStats.ts"), "utf8");
const bills = readFileSync(path.join(root, "artifacts/api-server/src/routes/bills.ts"), "utf8");
const openapi = readFileSync(path.join(root, "lib/api-spec/openapi.yaml"), "utf8");

check("export_sql_selects_invoice_number", reportStats.includes("s.invoice_number"));
check("export_sql_selects_invoice_book", reportStats.includes("s.invoice_book"));
check(
  "export_sql_casts_product_category_enum_to_text",
  reportStats.includes("p.category::text") && reportStats.includes("product_category"),
);
check("export_row_invoice_number_col", reports.includes('"Invoice Number"'));
check("export_row_invoice_book_col", reports.includes('"Invoice Book"'));
check("bills_linked_invoice_fields", bills.includes("linkedSaleInvoiceNumber") && bills.includes("linkedSaleInvoiceBook"));
check("bills_search_book_aware", bills.includes("bookFromQuery") && bills.includes("numberFromQuery"));
check("openapi_sale_invoice_book", openapi.includes("invoiceBook:") && openapi.includes("InvoiceBook:"));
check("openapi_purchase_book", openapi.includes("purchaseBook:") && openapi.includes("PurchaseInput:"));
check("openapi_mixed_metal_docs", openapi.includes("MIXED_METAL_INVOICE_BOOK") && openapi.includes("INVOICE_BOOK_METAL_MISMATCH"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll reports/bills/OpenAPI book checks passed");
