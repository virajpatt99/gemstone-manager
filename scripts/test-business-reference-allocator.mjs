// Run: npm exec --prefix scripts tsx -- scripts/test-business-reference-allocator.mjs
import {
  PURCHASE_COUNTER_NAMESPACE,
  MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE,
  allocateMaterialLotCode,
  allocateProductDisplayCode,
  allocatePurchaseNumber,
  createInMemoryBusinessRefCounterAdapter,
  materialLotCounterNamespace,
} from "../lib/jewellery-items/src/businessReferenceAllocator.ts";
import {
  formatMaterialLotBusinessRef,
  formatProductBusinessRef,
  formatPurchaseBusinessRef,
} from "../lib/jewellery-items/src/businessReferences.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

async function run() {
  const adapter = createInMemoryBusinessRefCounterAdapter();

  const p1 = await allocateProductDisplayCode(adapter, { itemTypeKey: "vinti", metalType: "gold" });
  const p2 = await allocateProductDisplayCode(adapter, { itemTypeKey: "vinti", metalType: "gold" });
  check("product_monotonic_gr", p1.displayCode === "GR0001" && p2.displayCode === "GR0002");
  check("product_prefix_gr", p1.prefix === "GR" && p1.sequence === 1);

  const gc1 = await allocateProductDisplayCode(adapter, { itemTypeKey: "chain", metalType: "gold" });
  check("namespace_independent_gc", gc1.displayCode === "GC0001");
  check("gr_counter_unaffected", adapter.getLastValue("GR") === 2);

  const prefixes = [
    ["religious_pendant", "gold", "GT"],
    ["om_pendant", "gold", "GM"],
    ["pendant", "gold", "GP"],
    ["pendant", "silver", "SP"],
    ["pendant_chain", "gold", "GC"],
  ];
  for (const [key, metal, expectedPrefix] of prefixes) {
    const r = await allocateProductDisplayCode(adapter, { itemTypeKey: key, metalType: metal, legacyCategory: "pendants" });
    check(`prefix_${expectedPrefix}_first`, r.prefix === expectedPrefix && r.displayCode.startsWith(expectedPrefix));
  }

  const { purchaseCounterNamespace } = await import("../lib/jewellery-items/src/invoiceBook.ts");
  const purNs = purchaseCounterNamespace("gold");
  const purAdapter = createInMemoryBusinessRefCounterAdapter();
  const pur1 = await allocatePurchaseNumber(purAdapter, "gold");
  const pur2 = await allocatePurchaseNumber(purAdapter, "gold");
  check("purchase_monotonic", pur1 === "PUR-001" && pur2 === "PUR-002");
  check("purchase_namespace", purAdapter.getLastValue(purNs) === 2);

  const bigPur = createInMemoryBusinessRefCounterAdapter({ [purNs]: 9999 });
  const pur10000 = await allocatePurchaseNumber(bigPur, "gold");
  check("purchase_10000", pur10000 === "PUR-10000");

  const lotAdapter = createInMemoryBusinessRefCounterAdapter();
  const lotA1 = await allocateMaterialLotCode(lotAdapter, { purchaseNumber: "PUR-001" });
  const lotA2 = await allocateMaterialLotCode(lotAdapter, { purchaseNumber: "PUR-001" });
  check("lot_per_purchase_seq", lotA1.lotCode === "LOT-PUR-001-001" && lotA2.lotCode === "LOT-PUR-001-002");
  check(
    "lot_namespace_purchase",
    lotA1.namespace === materialLotCounterNamespace("PUR-001"),
  );

  const lotB1 = await allocateMaterialLotCode(lotAdapter, { purchaseNumber: "PUR-002" });
  check("lot_other_purchase_restarts", lotB1.lotCode === "LOT-PUR-002-001");

  const orphan1 = await allocateMaterialLotCode(lotAdapter, { purchaseNumber: null });
  const orphan2 = await allocateMaterialLotCode(lotAdapter, { purchaseNumber: "" });
  check("lot_orphan_format", orphan1.lotCode === "LOT-001" && orphan2.lotCode === "LOT-002");
  check(
    "lot_orphan_namespace",
    orphan1.namespace === MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE,
  );

  const bigLot = createInMemoryBusinessRefCounterAdapter({ "LOT:PUR-12345": 999 });
  const lot1000 = await allocateMaterialLotCode(bigLot, { purchaseNumber: "PUR-12345" });
  check("lot_seq_1000", lot1000.lotCode === "LOT-PUR-12345-1000");

  const seeded = createInMemoryBusinessRefCounterAdapter({ GR: 5 });
  const afterSeed = await allocateProductDisplayCode(seeded, { itemTypeKey: "vinti", metalType: "gold" });
  check("seeded_counter", afterSeed.displayCode === "GR0006");

  const det1 = createInMemoryBusinessRefCounterAdapter();
  const det2 = createInMemoryBusinessRefCounterAdapter();
  const seqA = [
    await allocatePurchaseNumber(det1, "gold"),
    await allocateProductDisplayCode(det1, { itemTypeKey: "vinti", metalType: "gold" }),
  ];
  const seqB = [
    await allocatePurchaseNumber(det2, "gold"),
    await allocateProductDisplayCode(det2, { itemTypeKey: "vinti", metalType: "gold" }),
  ];
  check("deterministic_fresh_adapter", JSON.stringify(seqA) === JSON.stringify(seqB));

  check(
    "format_product_prefers_stored_display_code",
    formatProductBusinessRef({ id: 1, barcode: "MLJ00000001", displayCode: "GR0099" }).primary === "GR0099" &&
      formatProductBusinessRef({ id: 1, barcode: "MLJ00000001", displayCode: "GR0099" }).secondary ===
        "MLJ00000001",
  );
  check(
    "format_product_display_code_without_barcode",
    formatProductBusinessRef({ id: 42, displayCode: "GR0042" }).primary === "GR0042" &&
      formatProductBusinessRef({ id: 42, displayCode: "GR0042" }).kind === "display_code",
  );
  check(
    "format_product_fallback_no_stored",
    formatProductBusinessRef({ id: 42, metalType: "gold", jewelleryCategory: "ring" }).primary === "GR0042",
  );

  check(
    "format_purchase_prefers_purchase_number",
    formatPurchaseBusinessRef({ id: 9, purchaseNumber: "PUR-001", billNumber: "PUR-87282006" }) === "PUR-001",
  );
  check(
    "format_purchase_bill_fallback",
    formatPurchaseBusinessRef({ id: 442, billNumber: "PUR-87282006" }) === "PUR-87282006",
  );
  check("format_purchase_id_fallback_empty", formatPurchaseBusinessRef({ id: 7 }) === "");

  check(
    "format_lot_prefers_lot_code",
    formatMaterialLotBusinessRef({
      id: 421,
      lotCode: "LOT-PUR-001-001",
      materialName: "Dhechka",
      purchaseReference: "PUR-87282006",
    }).primary === "LOT-PUR-001-001",
  );
  check(
    "format_lot_legacy_fallback",
    formatMaterialLotBusinessRef({
      id: 421,
      materialName: "Dhechka",
      purchaseReference: "PUR-87282006",
    }).primary.includes("PUR-87282006"),
  );

  try {
    await createInMemoryBusinessRefCounterAdapter().reserveNext("   ");
    check("empty_namespace_rejected", false);
  } catch {
    check("empty_namespace_rejected", true);
  }

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll business reference allocator checks passed");
}

run().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
