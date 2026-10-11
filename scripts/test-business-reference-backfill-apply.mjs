/**
 * Backfill apply planner + safety checks (synthetic fixture, no DB).
 * Run: npm exec --prefix scripts tsx -- scripts/test-business-reference-backfill-apply.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildBackfillPlan,
  counterSeedRows,
  getBackfillAbortReasons,
  sliceBackfillApplyUpdates,
  validateBackfillPlanForApply,
} from "../lib/jewellery-items/src/businessReferenceBackfillApply.ts";
import { proposeProductMappings } from "../lib/jewellery-items/src/businessReferenceBackfill.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = JSON.parse(
  fs.readFileSync(path.join(root, "scripts/fixtures/business-ref-synthetic.json"), "utf8"),
);

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const rows = {
  products: fixture.products,
  purchases: fixture.purchases,
  materialLots: fixture.materialLots,
};

const plan = buildBackfillPlan(rows);
const validation = validateBackfillPlanForApply(plan, rows);
check("fixture_plan_ok", validation.ok, validation.abortReasons.join("; "));
check("no_duplicate_display", plan.duplicateDisplayCodes.length === 0);
check("no_duplicate_purchase_number", plan.purchaseNumberDuplicates.length === 0);

const slice = sliceBackfillApplyUpdates(plan);
check("purchases_apply_count", slice.purchases.length === 3);
check("lots_apply_count", slice.materialLots.length === 3);
check("products_apply_count", slice.products.length === 8);

const pur501 = slice.purchases.find((p) => p.id === 501);
check("purchase_bill_preserved", pur501?.legacy_bill_preserved === "SUP-INV-SYN-001");
check("purchase_proposed_pur", pur501?.proposed_purchase_number === "PUR-0001");

const lot601 = slice.materialLots.find((l) => l.id === 601);
check("lot_linked_purchase", lot601?.proposed_lot_code === "LOT-PUR-0001-001");

const withExisting = proposeProductMappings(
  [
    { id: 1010, barcode: "MLJ00001010", item_type_key: "vinti", metal_type: "gold" },
  ],
  undefined,
  { displayCodes: ["GR9999"] },
);
check("product_seq_after_existing_gr9999", withExisting[0]?.proposed_display_code === "GR10000");

const collisionReasons = getBackfillAbortReasons(
  {
    ...plan,
    duplicateDisplayCodes: [{ code: "GR0001", productIds: [1, 2] }],
  },
  rows,
);
check("abort_on_duplicate_gr", collisionReasons.some((r) => r.includes("duplicate proposed display_code")));

const seeds = counterSeedRows(plan.counterNamespaces);
check("seed_has_pur", seeds.some((s) => s.namespace === "PUR" && s.lastValue >= 1));
check("seed_has_gr", seeds.some((s) => s.namespace === "GR" && s.lastValue >= 1));

check(
  "apply_order_purchases_before_lots",
  slice.purchases.every((p) => p.proposed_purchase_number.startsWith("PUR-")),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll business reference backfill apply checks passed");
