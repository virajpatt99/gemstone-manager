/**
 * Startup schema index lifecycle (no DB). An index created at one step and dropped at a later step is
 * rebuilt on every boot, and a rebuild that hits existing duplicates aborts startup.
 *   node scripts/test-startup-schema-index-lifecycle.mjs [path/to/startupSchema.ts]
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
const norm = (s) => s.replace(/\s+/g, " ").trim();

const schemaPath = process.argv[2] ?? path.join(root, "artifacts", "api-server", "src", "lib", "startupSchema.ts");
const src = readFileSync(schemaPath, "utf8");
const stepNames = [...src.matchAll(/runSchemaStep\("(step_\d+)"/g)].map((m) => m[1]);
const steps = [...src.matchAll(/runSchemaStep\("(step_\d+)",\s*sql`([\s\S]*?)`\);/g)].map((m, i) => ({
  step: m[1],
  order: i,
  body: norm(m[2]),
}));

check("steps_parsed", stepNames.length === 153, `steps=${stepNames.length}`);
check("steps_sequential", stepNames.every((step, i) => step === `step_${i + 1}`));
check("completion_logs_153_steps", /logger\.info\(\{ steps: 153 \}, "Schema initialization complete"\)/.test(src));
check(
  "step_118_products_huid",
  steps.some((s) => s.step === "step_118" && s.body.includes("products") && s.body.includes("huid")),
);
check(
  "step_119_sale_items_huid",
  steps.some((s) => s.step === "step_119" && s.body.includes("sale_items") && s.body.includes("huid")),
);
check(
  "step_120_customers_gstin",
  steps.some((s) => s.step === "step_120" && s.body.includes("customers") && s.body.includes("gstin")),
);
check(
  "step_121_sales_customer_gstin",
  steps.some((s) => s.step === "step_121" && s.body.includes("sales") && s.body.includes("customer_gstin")),
);
check(
  "step_122_users_archived_at",
  steps.some((s) => s.step === "step_122" && s.body.includes("users") && s.body.includes("archived_at")),
);
check(
  "step_123_attendance_mark_status",
  steps.some((s) => s.step === "step_123" && s.body.includes("attendance") && s.body.includes("mark_status")),
);
check(
  "step_124_sales_customer_name_snapshot",
  steps.some((s) => s.step === "step_124" && s.body.includes("customer_name_snapshot")),
);
check(
  "step_128_sale_items_hsn_code",
  steps.some((s) => s.step === "step_128" && s.body.includes("sale_items") && s.body.includes("hsn_code")),
);
check(
  "step_131_sale_items_display_code",
  steps.some((s) => s.step === "step_131" && s.body.includes("sale_items") && s.body.includes("display_code")),
);
check(
  "step_132_payments_payment_method",
  steps.some((s) => s.step === "step_132" && s.body.includes("payments") && s.body.includes("payment_method")),
);
check(
  "step_133_payments_recorded_by",
  steps.some((s) => s.step === "step_133" && s.body.includes("payments") && s.body.includes("recorded_by")),
);

const created = [];
const dropped = [];
for (const s of steps) {
  for (const m of s.body.matchAll(/CREATE (UNIQUE )?INDEX IF NOT EXISTS "?(\w+)"? ON "?(\w+)"? ?\(([^)]*)\)/g)) {
    created.push({ ...s, unique: !!m[1], index: m[2], table: m[3], columns: m[4].replace(/"/g, "").trim() });
  }
  for (const m of s.body.matchAll(/DROP INDEX IF EXISTS "?(\w+)"?/g)) dropped.push({ ...s, index: m[1] });
}
check("indexes_parsed", created.length > 0 && dropped.length > 0, `created=${created.length} dropped=${dropped.length}`);

const rebuiltEveryBoot = created.filter((c) => dropped.some((d) => d.index === c.index && d.order > c.order));
check(
  "no_index_created_then_dropped_later",
  rebuiltEveryBoot.length === 0,
  rebuiltEveryBoot.map((c) => `${c.index}@${c.step}`).join(","),
);

check(
  "no_unique_index_on_products_source_material_lot_id",
  !created.some((c) => c.unique && c.table === "products" && c.columns === "source_material_lot_id"),
);
check("lot_index_never_created", !created.some((c) => c.index === "products_source_material_lot_unique"));

const stepBody = (name) => steps.find((s) => s.step === name)?.body;
const step144At = src.indexOf('runSchemaStep("step_144"');
const step145At = src.indexOf('runSchemaStep("step_145"');
const step144 = step144At >= 0 && step145At > step144At ? src.slice(step144At, step145At) : "";
check(
  "step_144_adds_category_values_without_prices",
  step144.includes("sql.raw") &&
    step144.includes("product_category") &&
    step144.includes("lucky") &&
    !step144.includes("design_price") &&
    !step144.includes("making_charge"),
);
check(
  "step_145_pricing_mode_defaults_metal_plus_making",
  stepBody("step_145") === "ALTER TABLE products ADD COLUMN IF NOT EXISTS pricing_mode TEXT DEFAULT 'metal_plus_making'",
);
check(
  "step_146_fills_only_null_pricing_mode",
  stepBody("step_146") === "UPDATE products SET pricing_mode = 'metal_plus_making' WHERE pricing_mode IS NULL",
);
check(
  "step_147_design_price_is_separate_and_not_backfilled",
  stepBody("step_147") === "ALTER TABLE products ADD COLUMN IF NOT EXISTS design_price TEXT",
);
check(
  "step_149_sale_line_snapshots_design_price",
  stepBody("step_148") === "ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS pricing_mode TEXT" &&
    stepBody("step_149") === "ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS design_price TEXT",
);
check(
  "step_151_exchange_replacement_snapshots_design_price",
  stepBody("step_150") === "ALTER TABLE exchange_replacement_items ADD COLUMN IF NOT EXISTS pricing_mode TEXT" &&
    stepBody("step_151") === "ALTER TABLE exchange_replacement_items ADD COLUMN IF NOT EXISTS design_price TEXT",
);
check(
  "step_152_product_images_sort_order",
  stepBody("step_152") === "ALTER TABLE product_images ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0",
);
check(
  "step_153_custom_orders_handover_image",
  stepBody("step_153") === "ALTER TABLE custom_orders ADD COLUMN IF NOT EXISTS handover_image_url TEXT",
);
check("step_46_drops_lot_index", stepBody("step_46") === "DROP INDEX IF EXISTS products_source_material_lot_unique");
check("step_69_still_drops_lot_index", stepBody("step_69") === "DROP INDEX IF EXISTS products_source_material_lot_unique");
check(
  "step_41_refinement_product_unique_intact",
  stepBody("step_41") ===
    "CREATE UNIQUE INDEX IF NOT EXISTS material_refinements_resulting_product_unique ON material_refinements (resulting_product_id) WHERE resulting_product_id IS NOT NULL",
);

if (failed) {
  console.error(`\n${failed} startup schema index lifecycle check(s) failed`);
  process.exit(1);
}
console.log("\nAll startup schema index lifecycle checks passed");
