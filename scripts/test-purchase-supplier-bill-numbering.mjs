/**
 * Focused checks: optional supplier bill vs internal PUR-### allocation.
 * Static/source + display helpers (no production writes).
 *
 * Run:
 *   node --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-purchase-supplier-bill-numbering.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { purchaseListLabels, purchaseNumberListLabel } from "../artifacts/jewelry-shop/src/lib/businessRefDisplay.ts";
import {
  allocatePurchaseNumber,
  createInMemoryBusinessRefCounterAdapter,
} from "../lib/jewellery-items/src/businessReferenceAllocator.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const purchasesRoute = readFileSync(
  path.join(root, "artifacts/api-server/src/routes/purchases.ts"),
  "utf8",
);
const schemaPurchases = readFileSync(path.join(root, "lib/db/src/schema/purchases.ts"), "utf8");
const startup = readFileSync(path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"), "utf8");
const newPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/purchases/new.tsx"), "utf8");
const listPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/purchases/index.tsx"), "utf8");
const detailPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/purchases/detail.tsx"), "utf8");
const i18n = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/i18n.ts"), "utf8");

check(
  "no_timestamp_pur_fallback",
  !purchasesRoute.includes("Date.now().toString().slice(-8)") &&
    !purchasesRoute.includes("`PUR-${Date.now()"),
);
check(
  "supplier_bill_null_when_blank",
  purchasesRoute.includes("supplierBillNumber") &&
    purchasesRoute.includes('String(billNumber ?? "").trim() || null'),
);
check(
  "still_allocates_internal_purchase_number",
  purchasesRoute.includes("allocatePurchaseNumber") &&
    purchasesRoute.includes("purchaseNumber,"),
);
check(
  "audit_keeps_both_fields_separate",
  purchasesRoute.includes("purchaseNumber,") &&
    purchasesRoute.includes("billNumber: supplierBillNumber"),
);
check(
  "schema_bill_number_nullable",
  /billNumber:\s*text\("bill_number"\)/.test(schemaPurchases) &&
    !/billNumber:\s*text\("bill_number"\)\.notNull\(\)/.test(schemaPurchases),
);
check(
  "startup_drops_bill_number_not_null",
  startup.includes("step_162") &&
    startup.includes("ALTER TABLE purchases ALTER COLUMN bill_number DROP NOT NULL"),
);
check("ui_new_labels_supplier_bill", newPage.includes("supplierBillNumber") && newPage.includes("supplierBillOptionalPh"));
check("ui_new_explains_internal_assignment", newPage.includes("purchaseNumberAssignedOnSave"));
check("ui_list_separates_labels", listPage.includes("purchaseNumberInternal") && listPage.includes("supplierBillNumber") && listPage.includes("notProvided"));
check("ui_detail_separates_labels", detailPage.includes("purchaseNumberInternal") && detailPage.includes("supplierBillNumber") && detailPage.includes("notProvided"));
check("ui_detail_no_fallback_to_bill_as_primary_alone", !detailPage.includes("purchase.bill_number ?? purchase.billNumber}"));
check("i18n_keys_present", i18n.includes("supplierBillNumber:") && i18n.includes("notProvided:") && i18n.includes("purchaseNumberInternal:"));

// Display helpers — never mix fields
const withBoth = purchaseListLabels({
  id: 443,
  purchaseNumber: "PUR-0001",
  billNumber: "PUR-03128105",
});
check("labels_internal_is_purchase_number", withBoth.purchaseNumber === "PUR-0001");
check("labels_supplier_is_bill", withBoth.supplierBill === "PUR-03128105");
check("labels_primary_prefers_internal", withBoth.primary === "PUR-0001");
check("labels_legacy_is_supplier_when_both", withBoth.legacyBill === "PUR-03128105");

const noBill = purchaseListLabels({ id: 10, purchaseNumber: "PUR-010", billNumber: null });
check("labels_missing_supplier_null", noBill.supplierBill === null && noBill.purchaseNumber === "PUR-010");

const onlyBillLegacy = purchaseListLabels({ id: 11, purchaseNumber: null, billNumber: "SUP-77" });
check("labels_legacy_bill_only_as_supplier", onlyBillLegacy.supplierBill === "SUP-77");
check("labels_legacy_no_internal", onlyBillLegacy.purchaseNumber === null);

check(
  "purchase_number_list_with_book",
  purchaseNumberListLabel({ purchaseNumber: "PUR-010", purchaseBook: "gold" }) === "Gold · PUR-010",
);
check(
  "purchase_number_list_missing_is_dash",
  purchaseNumberListLabel({ purchaseNumber: null, billNumber: "SUP-77" }) === "—",
);
check(
  "purchase_number_list_ignores_supplier_bill",
  purchaseNumberListLabel({ purchaseNumber: "PUR-0001", billNumber: "PUR-03128105" }) === "PUR-0001",
);

// Sequential allocator (in-memory) — same architecture as production adapter
const adapter = createInMemoryBusinessRefCounterAdapter({ "PUR:GOLD": 8 });
const a = await allocatePurchaseNumber(adapter, "gold");
const b = await allocatePurchaseNumber(adapter, "gold");
const c = await allocatePurchaseNumber(adapter, "gold");
check("seq_after_floor_8_is_009", a === "PUR-009");
check("seq_next_010", b === "PUR-010");
check("seq_next_011", c === "PUR-011");

// Concurrent-style unique reservation (in-memory serializes; proves no duplicate format)
const concurrentAdapter = createInMemoryBusinessRefCounterAdapter({ "PUR:GOLD": 20 });
const concurrent = await Promise.all([
  allocatePurchaseNumber(concurrentAdapter, "gold"),
  allocatePurchaseNumber(concurrentAdapter, "gold"),
  allocatePurchaseNumber(concurrentAdapter, "gold"),
]);
check(
  "concurrent_inmemory_unique",
  new Set(concurrent).size === 3 && concurrent.every((n) => /^PUR-\d+$/.test(n)),
  concurrent.join(","),
);

// Rollback simulation: reserve then discard in-memory snapshot
const rb = createInMemoryBusinessRefCounterAdapter({ "PUR:GOLD": 30 });
const before = rb.getLastValue("PUR:GOLD");
const reserved = await allocatePurchaseNumber(rb, "gold");
check("rollback_sim_reserved", reserved === "PUR-031");
// Simulate rollback by restoring last_value
const restored = createInMemoryBusinessRefCounterAdapter({ "PUR:GOLD": before });
check("rollback_sim_counter_restored", restored.getLastValue("PUR:GOLD") === before);
const afterRb = await allocatePurchaseNumber(restored, "gold");
check("rollback_sim_next_reuses_sequence", afterRb === "PUR-031");

// Silver book independent of gold
const silverAdapter = createInMemoryBusinessRefCounterAdapter({ "PUR:SILVER": 1 });
const silverNext = await allocatePurchaseNumber(silverAdapter, "silver");
check("silver_book_next_002", silverNext === "PUR-002");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll purchase supplier-bill / internal numbering checks passed");
