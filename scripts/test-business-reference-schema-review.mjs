/**
 * Stage 2A static schema review tests — no database connection.
 * Run: npm exec --prefix scripts tsx -- scripts/test-business-reference-schema-review.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function norm(s) {
  return s.replace(/\s+/g, " ").trim();
}

const ddl = read("scripts/schema-review/business-reference-stage-2a.sql");
const startup = read("artifacts/api-server/src/lib/startupSchema.ts");
const fragment = read("scripts/schema-review/startupSchema-step-105-proposed.ts.fragment");
const supabase = read("supabase-schema.sql");
const products = read("lib/db/src/schema/products.ts");
const purchases = read("lib/db/src/schema/purchases.ts");
const lots = read("lib/db/src/schema/material-stock.ts");
const counters = read("lib/db/src/schema/business-ref-counters.ts");
const dbIndex = read("lib/db/src/schema/index.ts");
const startupNorm = norm(startup);

check("ddl_products_display_code", /products ADD COLUMN IF NOT EXISTS display_code/i.test(ddl));
check("ddl_purchases_purchase_number", /purchases ADD COLUMN IF NOT EXISTS purchase_number/i.test(ddl));
check("ddl_lots_lot_code", /material_stock_lots ADD COLUMN IF NOT EXISTS lot_code/i.test(ddl));
check("ddl_counter_table", /CREATE TABLE IF NOT EXISTS business_ref_counters/i.test(ddl));
check("ddl_counter_non_negative", /last_value >= 0/i.test(ddl));
check("ddl_unique_display_code", /products_display_code_unique/i.test(ddl));
check(
  "ddl_unique_purchase_number_historical",
  /purchases_purchase_number_unique/i.test(ddl),
);
check(
  "startup_no_recreate_global_purchase_unique",
  /runSchemaStep\("step_110",\s*sql`SELECT 1`\)/.test(startup),
);
check("ddl_unique_lot_code", /material_stock_lots_lot_code_unique/i.test(ddl));
check(
  "ddl_partial_unique_trim_pattern",
  ddl.includes("TRIM(display_code) <> ''") &&
    ddl.includes("TRIM(purchase_number) <> ''") &&
    ddl.includes("TRIM(lot_code) <> ''"),
);
check("ddl_synced_with_startup", /startupSchema\.ts steps 105–111/i.test(ddl));

check("drizzle_products_displayCode", products.includes('displayCode: text("display_code")'));
check("drizzle_purchases_purchaseNumber", purchases.includes('purchaseNumber: text("purchase_number")'));
check("drizzle_lots_lotCode", lots.includes('lotCode: text("lot_code")'));
check("drizzle_counters_table", counters.includes("businessRefCountersTable") && counters.includes("namespace"));
check("drizzle_counters_lastValue", counters.includes('lastValue: integer("last_value")'));
check("drizzle_index_exports_counters", dbIndex.includes("./business-ref-counters"));

for (const step of ["step_105", "step_106", "step_107", "step_108", "step_109", "step_110", "step_111"]) {
  check(`startup_${step}`, startup.includes(`runSchemaStep("${step}"`));
}
check(
  "startup_merged_business_ref",
  startup.includes("products_display_code_unique") &&
    startup.includes("business_ref_counters") &&
    startup.includes("material_stock_lots_lot_code_unique"),
);
check("startup_completion_steps_178", /steps:\s*178/.test(startup));
check(
  "startup_invoice_book_columns",
  startup.includes("invoice_book") && startup.includes("purchase_book"),
);
check(
  "startup_composite_invoice_uniques",
  startup.includes("sales_invoice_book_number_unique")
    && startup.includes("purchases_purchase_book_number_unique"),
);
check(
  "startup_legacy_null_book_uniques",
  startup.includes("sales_invoice_number_legacy_null_book_unique")
    && startup.includes("purchases_purchase_number_legacy_null_book_unique"),
);
check(
  "startup_book_check_constraints",
  startup.includes("sales_invoice_book_check")
    && startup.includes("purchases_purchase_book_check"),
);
check(
  "startup_idempotent_alter",
  startup.includes("ADD COLUMN IF NOT EXISTS display_code") &&
    startup.includes("CREATE TABLE IF NOT EXISTS business_ref_counters"),
);

check(
  "startup_parity_display_code_column",
  startupNorm.includes("ALTER TABLE products ADD COLUMN IF NOT EXISTS display_code TEXT"),
);
check(
  "startup_parity_purchase_number_column",
  startupNorm.includes("ALTER TABLE purchases ADD COLUMN IF NOT EXISTS purchase_number TEXT"),
);
check(
  "startup_parity_lot_code_column",
  startupNorm.includes("ALTER TABLE material_stock_lots ADD COLUMN IF NOT EXISTS lot_code TEXT"),
);

check("fragment_matches_ddl_steps", fragment.includes("step_105") && fragment.includes("step_111"));
check(
  "fragment_idempotent_alter",
  fragment.includes("ADD COLUMN IF NOT EXISTS display_code") &&
    fragment.includes("CREATE TABLE IF NOT EXISTS business_ref_counters"),
);

check(
  "supabase_stage_2a_append",
  supabase.includes("Business reference columns (Stage 2A)") &&
    supabase.includes("products_display_code_unique"),
);

check(
  "purchases_bill_number_optional",
  purchases.includes('billNumber: text("bill_number")')
    && !purchases.includes('billNumber: text("bill_number").notNull()'),
);
check("purchases_purchase_book_column", purchases.includes('purchaseBook: text("purchase_book")'));
check("products_barcode_preserved", products.includes('barcode: text("barcode")'));
check("no_movement_schema_in_pack", !ddl.includes("stock_movements") && !ddl.includes("material_lot_movements"));

const allocator = read("lib/jewellery-items/src/businessReferenceAllocator.ts");
check("allocator_documents_pg_upsert", allocator.includes("ON CONFLICT") && allocator.includes("RETURNING last_value"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll business reference schema review checks passed");
