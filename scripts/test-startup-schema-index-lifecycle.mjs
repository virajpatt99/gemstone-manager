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
const steps = [...src.matchAll(/runSchemaStep\("(step_\d+)",\s*sql`([\s\S]*?)`\);/g)].map((m, i) => ({
  step: m[1],
  order: i,
  body: norm(m[2]),
}));

check("steps_parsed", steps.length === 119, `steps=${steps.length}`);
check("steps_sequential", steps.every((s, i) => s.step === `step_${i + 1}`));
check("completion_logs_119_steps", /logger\.info\(\{ steps: 119 \}, "Schema initialization complete"\)/.test(src));
check(
  "step_118_products_huid",
  steps.some((s) => s.step === "step_118" && s.body.includes("products") && s.body.includes("huid")),
);
check(
  "step_119_sale_items_huid",
  steps.some((s) => s.step === "step_119" && s.body.includes("sale_items") && s.body.includes("huid")),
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
