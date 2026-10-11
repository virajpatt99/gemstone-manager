import {
  formatProductBusinessRef,
  formatMaterialLotBusinessRef,
  formatMovementBusinessRef,
} from "../lib/jewellery-items/src/businessReferences.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const withBarcode = formatProductBusinessRef({
  id: 1585,
  barcode: "MLJ00001585",
  metalType: "gold",
  category: "ring",
});
check(
  "product_without_display_uses_barcode",
  withBarcode.primary === "MLJ00001585" && withBarcode.kind === "barcode",
);
const barcodeAndDisplay = formatProductBusinessRef({
  id: 10,
  barcode: "MLJ00000010",
  displayCode: "GR0001",
  metalType: "gold",
});
check(
  "product_prefers_display_code",
  barcodeAndDisplay.primary === "GR0001" &&
    barcodeAndDisplay.secondary === "MLJ00000010" &&
    barcodeAndDisplay.kind === "display_code",
);

const noBarcode = formatProductBusinessRef({
  id: 42,
  metalType: "gold",
  jewelleryCategory: "ring",
});
check("product_category_code", noBarcode.primary === "GR0042", noBarcode.primary);

const lot = formatMaterialLotBusinessRef({
  id: 421,
  materialName: "Dhechka",
  purchaseReference: "PUR-87282006",
});
check("material_lot_ref", lot.primary.includes("PUR-87282006") && lot.primary.includes("Dhechka"));

const move = formatMovementBusinessRef({ id: 1845, reference: "OS-1585-20250925", movementType: "sale" });
check("movement_uses_reference", move === "OS-1585-20250925");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll business reference checks passed");
