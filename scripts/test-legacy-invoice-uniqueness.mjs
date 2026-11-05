/**
 * Legacy NULL-book uniqueness + seed collision guards (no DB).
 * Run:
 *   node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-legacy-invoice-uniqueness.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  allocatedNumberBlockedByExistingBooks,
  startupBookCounterSeedWithLegacy,
  nextSequenceAfterSeed,
  formatBookAwareReference,
} from "./lib/invoice-book.mjs";
import { formatPurchaseNumber, formatSaleInvoice } from "./lib/invoice-numbering-policy.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const schema = readFileSync(
  path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"),
  "utf8",
);
const salesRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/routes/sales.ts"),
  "utf8",
);
const purchasesRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/routes/purchases.ts"),
  "utf8",
);

check(
  "schema_legacy_sales_unique",
  schema.includes("sales_invoice_number_legacy_null_book_unique")
    && schema.includes("(invoice_book IS NULL OR TRIM(invoice_book) = '')"),
);
check(
  "schema_legacy_purchases_unique",
  schema.includes("purchases_purchase_number_legacy_null_book_unique"),
);
check(
  "schema_no_auto_renumber",
  !schema.includes("UPDATE sales SET invoice_number")
    && !schema.includes("UPDATE purchases SET purchase_number"),
);
check("sales_alloc_safe_helper", salesRoute.includes("allocateSaleInvoiceNumberSafe"));
check("purchases_alloc_safe_helper", purchasesRoute.includes("allocatePurchaseNumberSafe"));
check(
  "sales_checks_existing_books",
  salesRoute.includes("allocatedNumberBlockedByExistingBooks"),
);

// Existing PUR-001 (null book) must not be reissued; silver next stays PUR-002
const silverSeed = startupBookCounterSeedWithLegacy({
  floor: 1,
  maxBookSequence: 0,
  maxLegacyNullBookSequence: 1,
});
check("pur001_legacy_seed", silverSeed === 1);
check(
  "pur001_not_reissued",
  formatPurchaseNumber(nextSequenceAfterSeed(silverSeed)) === "PUR-002",
);

// Existing MLJ-030 null-book → gold next at least 031; if legacy is 031 → next 032
const goldSeed30 = startupBookCounterSeedWithLegacy({
  floor: 30,
  maxLegacyNullBookSequence: 30,
});
check("legacy_mlj030_seed", goldSeed30 === 30);
check(
  "legacy_mlj030_next_031",
  formatSaleInvoice(nextSequenceAfterSeed(goldSeed30)) === "MLJ-031",
);

check(
  "null_blocks_gold",
  allocatedNumberBlockedByExistingBooks("gold", [null, undefined, ""]) === true,
);
check(
  "silver_does_not_block_gold",
  allocatedNumberBlockedByExistingBooks("gold", ["silver"]) === false,
);
check(
  "display_distinguishes_books",
  formatBookAwareReference("gold", "MLJ-031") !== formatBookAwareReference("silver", "MLJ-031"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll legacy invoice uniqueness checks passed");
