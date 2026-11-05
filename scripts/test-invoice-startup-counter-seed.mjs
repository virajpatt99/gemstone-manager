/**
 * Startup per-book invoice counter seeds — no DB.
 * Run:
 *   node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-invoice-startup-counter-seed.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SALE_GOLD_COUNTER_FLOOR,
  SALE_SILVER_COUNTER_FLOOR,
  PURCHASE_GOLD_COUNTER_FLOOR,
  PURCHASE_SILVER_COUNTER_FLOOR,
  SALE_INVOICE_NAMESPACE_GOLD,
  formatSaleInvoice,
  formatPurchaseNumber,
  recommendedCounterAfterHistorical,
  startupBookCounterSeed,
  startupBookCounterSeedWithLegacy,
  nextSaleInvoiceSequenceAfterSeed,
} from "./lib/invoice-numbering-policy.mjs";
import {
  allocateSaleInvoiceNumber,
  createInMemoryBusinessRefCounterAdapter,
} from "./lib/invoice-book.mjs";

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

check("step160_neutral", /runSchemaStep\("step_160",\s*sql`SELECT 1`\)/.test(schema));
check("step161_neutral", /runSchemaStep\("step_161",\s*sql`SELECT 1`\)/.test(schema));
check("step175_gold", schema.includes("step_175") && schema.includes("'MLJ:GOLD'"));
check("step176_silver", schema.includes("step_176") && schema.includes("'MLJ:SILVER'"));
check("step177_pur_gold", schema.includes("step_177") && schema.includes("'PUR:GOLD'"));
check("step178_pur_silver", schema.includes("step_178") && schema.includes("'PUR:SILVER'"));
check("legacy_unique_indexes", schema.includes("legacy_null_book_unique"));
check("book_check_constraints", schema.includes("sales_invoice_book_check") && schema.includes("purchases_purchase_book_check"));
check(
  "seeds_include_legacy_null",
  (schema.match(/invoice_book IS NULL OR TRIM\(invoice_book\) = ''/g) ?? []).length >= 2,
);

check(
  "gold_next_031",
  formatSaleInvoice(nextSaleInvoiceSequenceAfterSeed(SALE_GOLD_COUNTER_FLOOR)) === "MLJ-031",
);
check(
  "silver_next_010",
  formatSaleInvoice(nextSaleInvoiceSequenceAfterSeed(SALE_SILVER_COUNTER_FLOOR)) === "MLJ-010",
);
check(
  "pur_gold_next_044",
  formatPurchaseNumber(nextSaleInvoiceSequenceAfterSeed(PURCHASE_GOLD_COUNTER_FLOOR)) === "PUR-044",
);
check(
  "pur_silver_next_002",
  formatPurchaseNumber(nextSaleInvoiceSequenceAfterSeed(PURCHASE_SILVER_COUNTER_FLOOR)) === "PUR-002",
);
check("floor_constants", SALE_GOLD_COUNTER_FLOOR === 30 && SALE_SILVER_COUNTER_FLOOR === 9
  && PURCHASE_GOLD_COUNTER_FLOOR === 43 && PURCHASE_SILVER_COUNTER_FLOOR === 1);
check(
  "schema_floors_match",
  /SELECT 'MLJ:GOLD', GREATEST\(\s*30,/.test(schema)
    && /SELECT 'MLJ:SILVER', GREATEST\(\s*9,/.test(schema)
    && /SELECT 'PUR:GOLD', GREATEST\(\s*43,/.test(schema)
    && /SELECT 'PUR:SILVER', GREATEST\(\s*1,/.test(schema),
);
check(
  "legacy_raises_without_remap",
  startupBookCounterSeedWithLegacy({ floor: 30, maxLegacyNullBookSequence: 40 }) === 40,
);
check("remap_helper_still_separate", recommendedCounterAfterHistorical(27, 300) === 327);
check(
  "never_decrease",
  startupBookCounterSeed({ floor: 30, maxExistingSequence: 10, existingLastValue: 99 }) === 99,
);

const adapter = createInMemoryBusinessRefCounterAdapter({
  [SALE_INVOICE_NAMESPACE_GOLD]: 30,
});
const allocated = await Promise.all([
  allocateSaleInvoiceNumber(adapter, "gold"),
  allocateSaleInvoiceNumber(adapter, "gold"),
  allocateSaleInvoiceNumber(adapter, "gold"),
]);
check(
  "concurrent_unique_gold",
  new Set(allocated).size === 3 && allocated.includes("MLJ-031"),
);

const adapterSource = readFileSync(
  path.join(root, "artifacts/api-server/src/lib/businessRefCounter.ts"),
  "utf8",
);
for (const marker of [
  "INSERT INTO business_ref_counters",
  "ON CONFLICT (namespace) DO UPDATE",
  "business_ref_counters.last_value + 1",
  "RETURNING last_value",
]) {
  check(`pg_${marker.slice(0, 12).replace(/\W/g, "_")}`, adapterSource.includes(marker));
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll invoice startup counter seed checks passed");
