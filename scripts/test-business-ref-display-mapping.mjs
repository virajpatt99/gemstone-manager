/**
 * Cross-screen business reference formatting (no DB).
 */
import {
  formatMaterialLotBusinessRef,
  formatMovementBusinessRef,
  formatProductBusinessRef,
  formatPurchaseBusinessRef,
} from "../lib/jewellery-items/src/businessReferences.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

check(
  "purchase_prefers_purchase_number",
  formatPurchaseBusinessRef({ id: 99, purchaseNumber: "PUR-0006", billNumber: "PUR-87282006" }) === "PUR-0006",
);
check(
  "purchase_bill_fallback",
  formatPurchaseBusinessRef({ id: 99, purchaseNumber: null, billNumber: "SUP-001" }) === "SUP-001",
);

check(
  "lot_prefers_lot_code",
  formatMaterialLotBusinessRef({
    id: 3,
    lotCode: "LOT-PUR-0006-001",
    materialName: "Gold scrap",
    purchaseReference: "PUR-87282006",
  }).primary === "LOT-PUR-0006-001",
);

check(
  "movement_uses_stored_reference",
  formatMovementBusinessRef({ id: 1, reference: "ADJ-0048", movementType: "manual_adjustment" }) === "ADJ-0048",
);
check(
  "movement_purchase_ref",
  formatMovementBusinessRef({ id: 1, reference: "PUR-0007", movementType: "purchase_restock" }) === "PUR-0007",
);

const prod = formatProductBusinessRef({
  id: 1585,
  barcode: "MLJ00001585",
  displayCode: "GR0001",
  itemTypeKey: "vinti",
  category: "rings",
  metalType: "gold",
});
check("product_display_primary", prod.primary === "GR0001");
check("product_barcode_secondary", prod.secondary === "MLJ00001585");
check("product_scan_id_unchanged", prod.primary !== "MLJ00001585");

if (failed) process.exit(1);
console.log("\nAll business-ref display mapping checks passed");
