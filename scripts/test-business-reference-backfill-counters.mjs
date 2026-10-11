/**
 * Counter seed analysis for business-reference backfill (no DB).
 * Run: npm exec --prefix scripts tsx -- scripts/test-business-reference-backfill-counters.mjs
 */
import {
  buildCounterNamespaceSeeds,
  parseStoredMaterialLotCode,
  parseStoredProductDisplayCode,
  parseStoredPurchaseNumber,
  proposeMaterialLotMappings,
  proposeProductMappings,
  proposePurchaseMappings,
  isMaterialLotEligibleForLotCodeBackfill,
} from "../lib/jewellery-items/src/businessReferenceBackfill.ts";
import { MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE } from "../lib/jewellery-items/src/businessReferenceAllocator.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check("parse_product_gr", parseStoredProductDisplayCode("GR0042")?.sequence === 42);
check("parse_purchase_pur", parseStoredPurchaseNumber("PUR-0012") === 12);
check(
  "parse_lot_linked",
  parseStoredMaterialLotCode("LOT-PUR-0003-007")?.namespace === "LOT:PUR-0003" &&
    parseStoredMaterialLotCode("LOT-PUR-0003-007")?.sequence === 7,
);
check(
  "parse_lot_orphan",
  parseStoredMaterialLotCode("LOT-004")?.namespace === MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE,
);

check(
  "lot_skip_has_code",
  isMaterialLotEligibleForLotCodeBackfill({ id: 1, purchase_id: 1, lot_code: "LOT-PUR-0001-001" }) === false,
);

const purchases = proposePurchaseMappings([{ id: 1, bill_number: "LEG-1" }]);
const purchaseById = new Map(purchases.map((p) => [p.id, p]));
const lots = proposeMaterialLotMappings(
  [
    { id: 10, purchase_id: 1, material_name: "A" },
    { id: 11, purchase_id: 1, material_name: "B", lot_code: "LOT-PUR-0099-005" },
    { id: 12, purchase_id: null, material_name: "Orphan" },
  ],
  purchaseById,
);
check("lot_skips_existing_code", lots.every((l) => l.id !== 11));
check("lot_orphan_only_one", lots.filter((l) => l.purchase_id == null).length === 1);

const products = proposeProductMappings([
  { id: 1, barcode: "MLJ1", item_type_key: "vinti", metal_type: "gold" },
]);
const seeds = buildCounterNamespaceSeeds(products, purchases, lots, {
  displayCodes: ["GR9999"],
  purchaseNumbers: ["PUR-0050"],
  lotCodes: ["LOT-PUR-0099-005", "LOT-002"],
});

const seq = (ns) => seeds.find((s) => s.namespace === ns)?.finalSequence;
check("seed_pur_max", seq("PUR") === 50);
check("seed_gr_max", seq("GR") === 9999);
check("seed_lot_purchase_linked", seq("LOT:PUR-0001") === 1);
check("seed_lot_existing_purchase", seq("LOT:PUR-0099") === 5);
check("seed_lot_orphan", seq("LOT:ORPHAN") === 2);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll business reference backfill counter checks passed");
