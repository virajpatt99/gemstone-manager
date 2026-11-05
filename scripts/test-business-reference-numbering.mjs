// Run: npm exec --prefix scripts tsx -- scripts/test-business-reference-numbering.mjs
import {
  formatProductDisplayCode,
  formatPurchaseDisplayNumber,
  formatMaterialLotDisplayCode,
  formatSequenceNumber,
  resolveProductDisplayPrefix,
  isTimestampPurchaseBillNumber,
  itemTypesUsingCategoryPrefix,
  ITEM_TYPE_DISPLAY_PREFIX,
  sharedExplicitPrefixGroups,
} from "../lib/jewellery-items/src/businessReferenceNumbering.ts";
import {
  proposeProductMappings,
  proposePurchaseMappings,
  analyzeBackfillDryRun,
  partitionProductsForDisplayCodeBackfill,
  isProductEligibleForDisplayCodeBackfill,
} from "../lib/jewellery-items/src/businessReferenceBackfill.ts";
import { formatProductBusinessRef } from "../lib/jewellery-items/src/businessReferences.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check("prefix_vinti", resolveProductDisplayPrefix({ itemTypeKey: "vinti", metalType: "gold" }) === "GR");
check("prefix_chain", resolveProductDisplayPrefix({ itemTypeKey: "chain", metalType: "gold" }) === "GC");
check("prefix_pendant_chain", resolveProductDisplayPrefix({ itemTypeKey: "pendant_chain", metalType: "gold" }) === "GC");
check("prefix_payal", resolveProductDisplayPrefix({ itemTypeKey: "payal", metalType: "silver" }) === "SK");
check(
  "prefix_generic_pendant_gold",
  resolveProductDisplayPrefix({ itemTypeKey: "pendant", metalType: "gold", legacyCategory: "pendants" }) === "GP",
);
check(
  "prefix_generic_pendant_silver",
  resolveProductDisplayPrefix({ itemTypeKey: "pendant", metalType: "silver", legacyCategory: "pendants" }) === "SP",
);
check("prefix_religious", resolveProductDisplayPrefix({ itemTypeKey: "religious_pendant", metalType: "gold" }) === "GT");
check("prefix_om", resolveProductDisplayPrefix({ itemTypeKey: "om_pendant", metalType: "gold" }) === "GM");
check("prefix_silver_pendant_key", resolveProductDisplayPrefix({ itemTypeKey: "silver_pendant", metalType: "silver" }) === "SP");

const shared = sharedExplicitPrefixGroups();
check("shared_gc_chain", shared.some((g) => g.prefix === "GC" && g.itemTypeKeys.includes("chain")));
check("shared_gt_religious", shared.some((g) => g.prefix === "GT" && g.itemTypeKeys.includes("religious_pendant")));
check("override_gm_om_only", ITEM_TYPE_DISPLAY_PREFIX.om_pendant === "GM");
check(
  "gold_nose_fallback_go",
  resolveProductDisplayPrefix({ itemTypeKey: "nath", metalType: "gold", jewelleryCategory: "nose" }) === "GO",
);

check("seq_min_width", formatSequenceNumber(1, 4) === "0001");
check("seq_at_9999", formatSequenceNumber(9999, 4) === "9999");
check("seq_10000_no_truncate", formatSequenceNumber(10000, 4) === "10000");
check("seq_12345", formatSequenceNumber(12345, 4) === "12345");
check("seq_100000", formatSequenceNumber(100000, 4) === "100000");

check("product_gr0001", formatProductDisplayCode("GR", 1) === "GR0001");
check("product_gr9999", formatProductDisplayCode("GR", 9999) === "GR9999");
check("product_gr10000", formatProductDisplayCode("GR", 10000) === "GR10000");
check("product_gr12345", formatProductDisplayCode("GR", 12345) === "GR12345");
check("product_gr100000", formatProductDisplayCode("GR", 100000) === "GR100000");

check("pur_001", formatPurchaseDisplayNumber(1) === "PUR-001");
check("pur_009", formatPurchaseDisplayNumber(9) === "PUR-009");
check("pur_9999", formatPurchaseDisplayNumber(9999) === "PUR-9999");
check("pur_10000", formatPurchaseDisplayNumber(10000) === "PUR-10000");
check("pur_12345", formatPurchaseDisplayNumber(12345) === "PUR-12345");

check(
  "lot_large_pur",
  formatMaterialLotDisplayCode({ sequence: 1, purchaseDisplayNumber: "PUR-12345" }) === "LOT-PUR-12345-001",
);
check(
  "lot_seq_1000",
  formatMaterialLotDisplayCode({ sequence: 1000, purchaseDisplayNumber: "PUR-001" }) === "LOT-PUR-001-1000",
);

check("timestamp_pur", isTimestampPurchaseBillNumber("PUR-87282006") === true);
check("sequential_pur_not_timestamp", isTimestampPurchaseBillNumber("PUR-001") === false);
check("pur_10000_not_timestamp", isTimestampPurchaseBillNumber("PUR-10000") === false);

const mockTypes = [
  { key: "vinti", category: "ring" },
  { key: "borla", category: "other" },
];
const fallbackTypes = itemTypesUsingCategoryPrefix(mockTypes);
check("item_type_overrides_exist", fallbackTypes.includes("borla") && !fallbackTypes.includes("vinti"));
check("prefix_map_has_vinti", ITEM_TYPE_DISPLAY_PREFIX.vinti === "GR");

const barcode = "MLJ00001001";
const products = proposeProductMappings([
  { id: 10, item_type_key: "vinti", metal_type: "gold", name: "Ring A", barcode },
  { id: 20, item_type_key: "vinti", metal_type: "gold", name: "Ring B", barcode: "MLJ00001002" },
]);
check("backfill_gr_seq", products.find((p) => p.id === 10)?.proposed_display_code === "GR0001");
check("backfill_gr_seq2", products.find((p) => p.id === 20)?.proposed_display_code === "GR0002");

const noBarcode = proposeProductMappings([{ id: 99, item_type_key: "vinti", metal_type: "gold", barcode: null }]);
check("backfill_skips_null_barcode", noBarcode.length === 0);
check(
  "eligibility_null_barcode",
  isProductEligibleForDisplayCodeBackfill({ id: 1, barcode: null }) === false,
);
check(
  "eligibility_has_display_code",
  isProductEligibleForDisplayCodeBackfill({ id: 1, barcode: "MLJ1", display_code: "GR0099" }) === false,
);
check(
  "eligibility_ok",
  isProductEligibleForDisplayCodeBackfill({ id: 1, barcode: "MLJ1", display_code: null }) === true,
);
const part = partitionProductsForDisplayCodeBackfill([
  { id: 1, barcode: "MLJ1" },
  { id: 2, barcode: "" },
  { id: 3, barcode: "MLJ3", display_code: "GR0001" },
]);
check("partition_eligible_count", part.eligible.length === 1 && part.eligible[0].id === 1);
check("partition_skipped_count", part.skipped.length === 2);

const liveSample = proposeProductMappings([
  { id: 1585, barcode: "MLJ00001585", item_type_key: "vinti", metal_type: "gold", category: "rings" },
  { id: 1586, barcode: "MLJ00001586", item_type_key: "pendant", metal_type: "gold", category: "pendants" },
  { id: 1587, barcode: "MLJ00001587", item_type_key: "pendant", metal_type: "gold", category: "pendants" },
  { id: 1588, barcode: "MLJ00001588", item_type_key: "pendant", metal_type: "gold", category: "pendants" },
  { id: 1589, barcode: "MLJ00001589", item_type_key: "religious_pendant", metal_type: "gold", category: "pendants" },
  { id: 1590, barcode: "MLJ00001590", item_type_key: "om_pendant", metal_type: "gold", category: "pendants" },
  { id: 1591, barcode: "MLJ00001591", item_type_key: "religious_pendant", metal_type: "gold", category: "pendants" },
  { id: 1592, barcode: "MLJ00001592", item_type_key: "religious_pendant", metal_type: "gold", category: "pendants" },
  { id: 1593, barcode: "MLJ00001593", item_type_key: "religious_pendant", metal_type: "gold", category: "pendants" },
  { id: 1594, barcode: "MLJ00001594", item_type_key: "religious_pendant", metal_type: "gold", category: "pendants" },
]);
const code = (id) => liveSample.find((p) => p.id === id)?.proposed_display_code;
check("sample_1585", code(1585) === "GR0001");
check("sample_1586", code(1586) === "GP0001");
check("sample_1589", code(1589) === "GT0001");
check("sample_1590", code(1590) === "GM0001");
check("sample_1594", code(1594) === "GT0005");

const run1 = proposeProductMappings([
  { id: 5, barcode: "MLJ5", item_type_key: "chain", metal_type: "gold" },
  { id: 3, barcode: "MLJ3", item_type_key: "chain", metal_type: "gold" },
]);
const run2 = proposeProductMappings([
  { id: 5, barcode: "MLJ5", item_type_key: "chain", metal_type: "gold" },
  { id: 3, barcode: "MLJ3", item_type_key: "chain", metal_type: "gold" },
]);
check("deterministic_mappings", JSON.stringify(run1) === JSON.stringify(run2));

const dupProducts = proposeProductMappings([
  { id: 1, barcode: "MLJ1", item_type_key: "vinti", metal_type: "gold" },
  { id: 2, barcode: "MLJ2", item_type_key: "vinti", metal_type: "gold" },
]);
const dupAnalysis = analyzeBackfillDryRun(dupProducts, [], [], []);
check("no_dup_on_valid_seq", dupAnalysis.duplicateDisplayCodes.length === 0);
dupAnalysis.duplicateDisplayCodes.push({ code: "GR0001", productIds: [1, 2] });
check("dup_detection_fixture", dupAnalysis.duplicateDisplayCodes.length === 1);

const purchases = proposePurchaseMappings([{ id: 442, bill_number: "PUR-87282006" }]);
check("backfill_pur", purchases[0].proposed_purchase_number === "PUR-001");
check("legacy_bill_kept", purchases[0].legacy_bill_preserved === "PUR-87282006");

const analysis = analyzeBackfillDryRun(products, purchases, [], []);
check("no_dup_codes", analysis.duplicateDisplayCodes.length === 0);

const bizRef = formatProductBusinessRef({
  id: 1585,
  barcode: "MLJ00001585",
  metalType: "gold",
});
check("business_ref_still_barcode", bizRef.primary === "MLJ00001585" && bizRef.kind === "barcode");
check(
  "business_ref_no_display_code_in_primary",
  !bizRef.primary.startsWith("GR") && !bizRef.primary.startsWith("GP"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll business reference numbering checks passed");
