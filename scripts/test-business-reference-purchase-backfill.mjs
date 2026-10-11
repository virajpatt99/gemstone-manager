/**
 * Purchase-number backfill planner tests (no DB).
 * Run: npm exec --prefix scripts tsx -- scripts/test-business-reference-purchase-backfill.mjs
 */
import {
  analyzeBackfillDryRun,
  isPurchaseEligibleForPurchaseNumberBackfill,
  partitionPurchasesForPurchaseNumberBackfill,
  proposeMaterialLotMappings,
  proposePurchaseMappings,
} from "../lib/jewellery-items/src/businessReferenceBackfill.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const byId = (rows, id) => rows.find((p) => p.id === id);

check(
  "eligible_without_purchase_number",
  isPurchaseEligibleForPurchaseNumberBackfill({ id: 1, bill_number: "PUR-87282006" }) === true,
);
check(
  "not_eligible_with_purchase_number",
  isPurchaseEligibleForPurchaseNumberBackfill({
    id: 2,
    bill_number: "INV-1",
    purchase_number: "PUR-0012",
  }) === false,
);
check(
  "legacy_bill_not_treated_as_purchase_number",
  isPurchaseEligibleForPurchaseNumberBackfill({ id: 3, bill_number: "PUR-87282006", purchase_number: null }) === true,
);

const mixed = proposePurchaseMappings([
  { id: 10, bill_number: "LEG-A", purchase_number: "PUR-0005" },
  { id: 11, bill_number: "PUR-87282006" },
  { id: 12, bill_number: "LEG-C" },
]);
check(
  "preserve_existing_number",
  byId(mixed, 10)?.proposed_purchase_number === "PUR-0005" &&
    byId(mixed, 10)?.preserved_existing_purchase_number === true,
);
check(
  "preserve_legacy_bill",
  byId(mixed, 10)?.legacy_bill_preserved === "LEG-A" && byId(mixed, 11)?.legacy_bill_preserved === "PUR-87282006",
);
check("allocate_skips_used_sequence", byId(mixed, 11)?.proposed_purchase_number === "PUR-0001");
check("allocate_next_free", byId(mixed, 12)?.proposed_purchase_number === "PUR-0002");
check(
  "no_pur_gaps_from_preservation",
  byId(mixed, 11)?.sequence === 1 && byId(mixed, 12)?.sequence === 2 && byId(mixed, 10)?.sequence === 5,
);

const { eligible, skipped } = partitionPurchasesForPurchaseNumberBackfill([
  { id: 1, bill_number: "A", purchase_number: "PUR-0003" },
  { id: 2, bill_number: "B" },
]);
check("partition_skipped_one", skipped.length === 1 && skipped[0].reason === "has_purchase_number");
check("partition_eligible_one", eligible.length === 1 && eligible[0].id === 2);

const dupRows = proposePurchaseMappings([
  { id: 1, bill_number: "A", purchase_number: "PUR-0002" },
  { id: 2, bill_number: "B", purchase_number: "PUR-0002" },
  { id: 3, bill_number: "C" },
]);
const dupAnalysis = analyzeBackfillDryRun([], dupRows, [], []);
check(
  "duplicate_purchase_number_detected",
  dupAnalysis.purchaseNumberDuplicates.some(
    (d) => d.purchase_number === "PUR-0002" && d.purchaseIds.length === 2,
  ),
);
check(
  "new_allocation_avoids_collision",
  dupRows.find((r) => r.id === 3)?.proposed_purchase_number === "PUR-0001",
);

const sequential = proposePurchaseMappings([
  { id: 100, bill_number: "B1" },
  { id: 101, bill_number: "B2" },
  { id: 102, bill_number: "B3" },
]);
check("sequential_pur_0001", byId(sequential, 100)?.proposed_purchase_number === "PUR-0001");
check("sequential_pur_0002", byId(sequential, 101)?.proposed_purchase_number === "PUR-0002");
check("sequential_pur_0003", byId(sequential, 102)?.proposed_purchase_number === "PUR-0003");

const purchaseMaps = proposePurchaseMappings([
  { id: 501, bill_number: "SUP-1", purchase_number: "PUR-0010" },
  { id: 502, bill_number: "SUP-2" },
]);
const purchaseById = new Map(purchaseMaps.map((x) => [x.id, x]));
const lots = proposeMaterialLotMappings([{ id: 601, purchase_id: 501, material_name: "Gold" }], purchaseById);
check("lots_use_preserved_purchase_number", lots[0]?.purchase_number === "PUR-0010");
check("lot_code_uses_preserved_pur", lots[0]?.proposed_lot_code === "LOT-PUR-0010-001");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll business reference purchase backfill checks passed");
