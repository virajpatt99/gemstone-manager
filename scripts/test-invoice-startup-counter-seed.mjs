/**
 * Startup MLJ counter seed (step_160) — no DB.
 * Run: node scripts/test-invoice-startup-counter-seed.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SALE_INVOICE_PHYSICAL_FLOOR,
  formatSaleInvoice,
  recommendedCounterAfterHistorical,
  startupSaleInvoiceCounterSeed,
  nextSaleInvoiceSequenceAfterSeed,
} from "./lib/invoice-numbering-policy.mjs";
import {
  allocateSaleInvoiceNumber,
  createInMemoryBusinessRefCounterAdapter,
  SALE_INVOICE_COUNTER_NAMESPACE,
} from "../lib/jewellery-items/src/businessReferenceAllocator.ts";
import { BUSINESS_REF_COUNTER_UPSERT_MARKERS } from "../artifacts/api-server/src/lib/businessRefCounter.ts";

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
const step160 = schema.match(/runSchemaStep\("step_160",[\s\S]*?\n  `\);/)?.[0] ?? "";

check("step160_found", step160.includes("step_160") && step160.includes("'MLJ'"));
check("step160_floor_27", /GREATEST\(\s*27\s*,/.test(step160));
check(
  "step160_uses_max_mlj",
  step160.includes("MAX(CAST(SUBSTRING(invoice_number FROM 5) AS INTEGER))")
    && step160.includes("invoice_number ~ '^MLJ-[0-9]+$'"),
);
check(
  "step160_no_sale_count_reservation",
  !step160.includes("COUNT(*)")
    && !/27\s*\+\s*\(/.test(step160)
    && !step160.includes("sale_count"),
);
check(
  "step160_never_decreases",
  step160.includes("ON CONFLICT (namespace) DO UPDATE")
    && step160.includes("GREATEST(")
    && step160.includes("business_ref_counters.last_value"),
);
check("step158_untouched_select1", /runSchemaStep\("step_158",\s*sql`SELECT 1`\)/.test(schema));
check("step159_untouched_select1", /runSchemaStep\("step_159",\s*sql`SELECT 1`\)/.test(schema));
check(
  "step161_pur_unchanged",
  /runSchemaStep\("step_161",[\s\S]*?'PUR'[\s\S]*?GREATEST\(\s*8\s*,/.test(schema)
    && !/runSchemaStep\("step_161",[\s\S]*?COUNT\(\*\)/.test(schema),
);

// Fresh DB → counter 27 → next MLJ-028
const fresh = startupSaleInvoiceCounterSeed({});
check("fresh_seed_27", fresh === SALE_INVOICE_PHYSICAL_FLOOR && fresh === 27);
check(
  "fresh_next_mlj_028",
  formatSaleInvoice(nextSaleInvoiceSequenceAfterSeed(fresh)) === "MLJ-028",
);

// Existing MLJ-027 → seed ≥ 27 → next MLJ-028
const after027 = startupSaleInvoiceCounterSeed({ maxExistingMljSequence: 27 });
check("existing_mlj_027_seed", after027 === 27);
check(
  "existing_mlj_027_next",
  formatSaleInvoice(nextSaleInvoiceSequenceAfterSeed(after027)) === "MLJ-028",
);

// Highest MLJ-100 → next MLJ-101
const after100 = startupSaleInvoiceCounterSeed({ maxExistingMljSequence: 100 });
check("existing_mlj_100_seed", after100 === 100);
check(
  "existing_mlj_100_next",
  formatSaleInvoice(nextSaleInvoiceSequenceAfterSeed(after100)) === "MLJ-101",
);

// 300 historical sales with NULL invoices must NOT advance past floor/max
const nullHeavy = startupSaleInvoiceCounterSeed({
  maxExistingMljSequence: 0,
  // saleCount intentionally ignored by startup seed API
});
check("null_invoices_stay_at_floor", nullHeavy === 27);
check(
  "null_invoices_next_still_028",
  formatSaleInvoice(nextSaleInvoiceSequenceAfterSeed(nullHeavy)) === "MLJ-028",
);
check(
  "remap_helper_still_reserves_separately",
  recommendedCounterAfterHistorical(27, 300) === 327
    && recommendedCounterAfterHistorical(27, 300) !== nullHeavy,
);

// Existing counter never decreases
check(
  "never_decrease_below_live_counter",
  startupSaleInvoiceCounterSeed({ maxExistingMljSequence: 50, existingLastValue: 200 }) === 200,
);
check(
  "never_decrease_when_max_lower",
  startupSaleInvoiceCounterSeed({ maxExistingMljSequence: 10, existingLastValue: 40 }) === 40,
);
check(
  "raises_when_max_above_counter",
  startupSaleInvoiceCounterSeed({ maxExistingMljSequence: 150, existingLastValue: 40 }) === 150,
);

// Concurrent-style unique allocations from seeded counter (in-memory + PG upsert markers)
const adapter = createInMemoryBusinessRefCounterAdapter({
  [SALE_INVOICE_COUNTER_NAMESPACE]: 27,
});
const allocated = await Promise.all([
  allocateSaleInvoiceNumber(adapter),
  allocateSaleInvoiceNumber(adapter),
  allocateSaleInvoiceNumber(adapter),
]);
check(
  "concurrent_unique_invoices",
  allocated.length === 3
    && new Set(allocated).size === 3
    && allocated.includes("MLJ-028")
    && allocated.includes("MLJ-029")
    && allocated.includes("MLJ-030"),
);
const adapterSource = readFileSync(
  path.join(root, "artifacts/api-server/src/lib/businessRefCounter.ts"),
  "utf8",
);
for (const marker of BUSINESS_REF_COUNTER_UPSERT_MARKERS) {
  check(`pg_upsert_${marker.slice(0, 16).replace(/\W/g, "_")}`, adapterSource.includes(marker));
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll invoice startup counter seed checks passed");
