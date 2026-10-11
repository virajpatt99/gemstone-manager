// Run: npm exec --prefix scripts tsx -- scripts/test-business-reference-fixture.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  formatProductDisplayCode,
  formatPurchaseDisplayNumber,
  formatMaterialLotDisplayCode,
} from "../lib/jewellery-items/src/businessReferenceNumbering.ts";
import {
  analyzeBackfillDryRun,
  isProductEligibleForDisplayCodeBackfill,
  partitionProductsForDisplayCodeBackfill,
  proposeMaterialLotMappings,
  proposeProductMappings,
  proposePurchaseMappings,
} from "../lib/jewellery-items/src/businessReferenceBackfill.ts";
import { formatProductBusinessRef } from "../lib/jewellery-items/src/businessReferences.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixturePath = path.join(root, "scripts", "fixtures", "business-ref-synthetic.json");
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

function code(products, id) {
  return products.find((p) => p.id === id)?.proposed_display_code;
}

const { eligible, skipped } = partitionProductsForDisplayCodeBackfill(fixture.products);
check("eligibility_skips_null_barcode", skipped.some((s) => s.id === 1008 && s.reason === "missing_barcode"));
check("eligibility_skips_display_code", skipped.some((s) => s.id === 1009 && s.reason === "has_display_code"));
check("eligibility_includes_eight", eligible.length === 8);

check(
  "not_eligible_null_barcode",
  isProductEligibleForDisplayCodeBackfill(fixture.products.find((p) => p.id === 1008)) === false,
);
check(
  "not_eligible_has_display_code",
  isProductEligibleForDisplayCodeBackfill(fixture.products.find((p) => p.id === 1009)) === false,
);

const productMaps = proposeProductMappings(fixture.products);
check("prefix_gr_ring", code(productMaps, 1001) === "GR0001");
check("prefix_gr_ring_b", code(productMaps, 1010) === "GR0002");
check("prefix_gc_chain", code(productMaps, 1002) === "GC0001");
check("prefix_gp_pendant_a", code(productMaps, 1003) === "GP0001");
check("prefix_gp_pendant_b", code(productMaps, 1007) === "GP0002");
check("prefix_gt_religious", code(productMaps, 1004) === "GT0001");
check("prefix_gm_om", code(productMaps, 1005) === "GM0001");
check("prefix_sp_silver", code(productMaps, 1006) === "SP0001");
check("excluded_not_in_mappings", productMaps.every((p) => p.id !== 1008 && p.id !== 1009));

const purchaseMaps = proposePurchaseMappings(fixture.purchases);
const pur = (id) => purchaseMaps.find((p) => p.id === id);
check("pur_seq_501", pur(501)?.proposed_purchase_number === "PUR-0001");
check("pur_seq_502", pur(502)?.proposed_purchase_number === "PUR-0002");
check("pur_legacy_timestamp", pur(502)?.bill_number_is_timestamp === true);
check("pur_legacy_preserved", pur(502)?.legacy_bill_preserved === "PUR-87282006");
check("pur_seq_503", pur(503)?.proposed_purchase_number === "PUR-0003");

const purchaseById = new Map(purchaseMaps.map((p) => [p.id, p]));
const lotMaps = proposeMaterialLotMappings(fixture.materialLots, purchaseById);
const lot = (id) => lotMaps.find((l) => l.id === id);
check("lot_first_on_purchase", lot(601)?.proposed_lot_code === "LOT-PUR-0001-001");
check("lot_second_on_purchase", lot(602)?.proposed_lot_code === "LOT-PUR-0001-002");
check("lot_orphan", lot(603)?.proposed_lot_code === "LOT-001");
check("lot_orphan_no_purchase_number", lot(603)?.purchase_number == null);

const analysis = analyzeBackfillDryRun(productMaps, purchaseMaps, lotMaps, []);
check("no_duplicate_display_codes", analysis.duplicateDisplayCodes.length === 0);
check(
  "purchase_bill_duplicate_detected",
  analysis.purchaseBillDuplicates.some((d) => d.bill_number === "SUP-INV-SYN-001" && d.purchaseIds.length === 2),
);

const counterSeq = (name) => analysis.counterNamespaces.find((c) => c.namespace === name)?.finalSequence;
check("counter_namespace_pur", counterSeq("PUR") === 3);
check("counter_namespace_lot_purchase", counterSeq("LOT:PUR-0001") === 2);
check("counter_namespace_lot_orphan", counterSeq("LOT:ORPHAN") === 1);
check("counter_namespace_gr_prefix", counterSeq("GR") === 2);

const analysisWithExisting = analyzeBackfillDryRun(productMaps, purchaseMaps, lotMaps, [], [], {
  displayCodes: fixture.products.map((p) => p.display_code),
});
check(
  "counter_gr_includes_existing_display_code",
  analysisWithExisting.counterNamespaces.find((c) => c.namespace === "GR")?.finalSequence === 9999,
);

const runA = proposeProductMappings(fixture.products);
const runB = proposeProductMappings(fixture.products);
check("deterministic_product_mappings", JSON.stringify(runA) === JSON.stringify(runB));

check("seq_above_9999_product", formatProductDisplayCode("GR", 10000) === "GR10000");
check("seq_above_9999_purchase", formatPurchaseDisplayNumber(10000) === "PUR-10000");
check(
  "seq_above_9999_lot",
  formatMaterialLotDisplayCode({ sequence: 1, purchaseDisplayNumber: "PUR-12345" }) === "LOT-PUR-12345-001",
);

const bizRef = formatProductBusinessRef({
  id: 1001,
  barcode: "MLJ00001001",
  metalType: "gold",
});
check("barcode_primary_mlj", bizRef.primary === "MLJ00001001" && bizRef.kind === "barcode");
check("barcode_not_display_code", !bizRef.primary.startsWith("GR"));

if (failed) {
  console.error(`\n${failed} fixture check(s) failed`);
  process.exit(1);
}
console.log("\nAll business reference fixture checks passed");
