/**
 * Colour variants and quantity-tracked items. Synthetic data only. No database.
 */
import { readFileSync } from "node:fs";
import {
  TRACKING_DESIGN,
  TRACKING_LABELED,
  TRACKING_QUANTITY,
  TRACKING_VARIANT,
  applySaleStock,
  catalogCountFor,
  catalogGroups,
  catalogInventorySummary,
  combinedVariantQuantity,
  isSellableCatalogProduct,
  isDesignParent,
  deactivateVariant,
  duplicateColourError,
  isVariantActive,
  parseVariantDrafts,
  planColourVariants,
  productTrackingMode,
  renameVariantColour,
  requiresIndividualLabel,
  resolveBarcodeForSale,
  restoreSaleStock,
  movementProductLabel,
  saleDescription,
  variantAddTargetError,
} from "../lib/jewellery-items/src/index.ts";

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${msg}`);
  } else {
    failed++;
    console.error(`  ✗ ${msg}`);
  }
}

const drafts = parseVariantDrafts([
  { color: "Green", quantity: 3, weight: null },
  { color: "Maroon", quantity: 2, weight: "" },
  { color: "Pink", quantity: 2 },
]);
assert(drafts.ok, "three colours are accepted");
const planned = drafts.ok ? planColourVariants("12.500", drafts.variants) : { ok: false, error: "parse" };
assert(planned.ok, "shared design weight is copied onto each colour");
const variants = planned.ok ? planned.variants : [];
assert(combinedVariantQuantity(variants) === 7, "combined quantity is 7");
assert(variants.every((row) => row.weight === "12.5"), "shared weight stays 12.5 on every colour");
assert(variants.every((row) => row.trackingMode === TRACKING_VARIANT), "each colour is a variant");

const different = planColourVariants("10", [
  { color: "Red", quantity: 1, weight: "10" },
  { color: "Black", quantity: 1, weight: "11.25" },
]);
assert(different.ok && different.variants[1].weight === "11.25", "a colour can keep its own weight");
assert(different.ok && different.variants[0].weight === "10", "another colour can keep the shared weight");

const duplicate = parseVariantDrafts([
  { color: "Green", quantity: 1 },
  { color: "green", quantity: 1 },
]);
assert(!duplicate.ok, "the same colour cannot be added twice");

const parent = {
  id: 1,
  name: "Necklace Design A",
  quantity: 0,
  weight: "12.5",
  barcode: "DESIGN-1",
  tracking_mode: TRACKING_DESIGN,
};
const green = {
  id: 2,
  name: "Necklace Design A",
  quantity: 3,
  weight: "12.5",
  barcode: "VAR-GREEN",
  display_code: "GR1002",
  tracking_mode: TRACKING_VARIANT,
  parent_product_id: 1,
  variant_color: "Green",
};
const maroon = { ...green, id: 3, quantity: 2, barcode: "VAR-MAROON", display_code: "GR1003", variant_color: "Maroon" };
const pink = { ...green, id: 4, quantity: 2, barcode: "VAR-PINK", display_code: "GR1004", variant_color: "Pink" };
const small = {
  id: 5,
  name: "Small earring",
  quantity: 10,
  weight: "1.2",
  barcode: "QTY-5",
  tracking_mode: TRACKING_QUANTITY,
};
const labeled = { id: 6, name: "Old chain", quantity: 1, barcode: "OLD-6", tracking_mode: null };

assert(productTrackingMode(labeled) === TRACKING_LABELED, "existing products stay labeled");
assert(isDesignParent(parent), "design parent is not a stock piece");
assert(!requiresIndividualLabel(parent) && !requiresIndividualLabel(small), "designs and quantity items do not need a tag");
assert(requiresIndividualLabel(green) && requiresIndividualLabel(labeled), "variants and existing pieces still get tags");
assert(saleDescription(green) === "Necklace Design A · Green", "invoice text names the colour");
assert(saleDescription(small) === "Small earring", "quantity items keep their own name");

const groups = catalogGroups([parent, green, maroon, pink, small, labeled]);
assert(groups.length === 3, "colours are grouped under the design");
const designGroup = groups.find((group) => group.product.id === 1);
assert(designGroup?.variants.length === 3, "the design shows all three colours");
assert(combinedVariantQuantity(designGroup?.variants ?? []) === 7, "the design card total is 7");

const sold = applySaleStock([parent, green, maroon, pink], [{ productId: 2, pcs: 1 }]);
assert(sold.ok, "selling one green piece is allowed");
assert(sold.ok && sold.movements.length === 1 && sold.movements[0].productId === 2, "the movement is the green variant");
assert(sold.ok && sold.movements[0].before === 3 && sold.movements[0].after === 2 && sold.movements[0].color === "Green", "only green stock changes");
assert(maroon.quantity === 2 && pink.quantity === 2, "maroon and pink stay unchanged");

const blockedParent = applySaleStock([parent, green], [{ productId: 1, pcs: 1 }]);
assert(!blockedParent.ok, "the design itself cannot be sold");

const short = applySaleStock([green], [{ productId: 2, pcs: 4 }]);
assert(!short.ok, "green cannot be sold below zero");

const restored = restoreSaleStock(
  [{ ...green, quantity: 2 }, maroon, pink],
  [{ productId: 2, pcs: 1 }],
);
assert(restored.ok && restored.movements[0].productId === 2 && restored.movements[0].after === 3, "cancelling restores only green");

const qtySale = applySaleStock([small], [{ productId: 5, pcs: 3 }]);
assert(qtySale.ok && qtySale.movements[0].before === 10 && qtySale.movements[0].after === 7, "quantity-tracked stock drops by the sold count");
const qtyShort = applySaleStock([small], [{ productId: 5, pcs: 11 }]);
assert(!qtyShort.ok, "quantity-tracked stock cannot go negative");
const qtyRestore = restoreSaleStock([{ ...small, quantity: 7 }], [{ productId: 5, pcs: 3 }]);
assert(qtyRestore.ok && qtyRestore.movements[0].after === 10, "cancelling a quantity sale restores the same item");

const pinkLater = planColourVariants("12.500", [{ color: "Pink", quantity: 2, weight: "11.250" }]);
assert(pinkLater.ok && pinkLater.variants[0].quantity === 2 && pinkLater.variants[0].weight === "11.25", "a colour added later keeps its own quantity and weight");
assert(green.quantity === 3 && maroon.quantity === 2, "planning a new colour does not change existing quantities");
assert(duplicateColourError(["Green", "Maroon"], ["Pink"]) === null, "a new colour name is accepted");
assert(String(duplicateColourError(["Green", "Maroon"], ["green"])).includes("already"), "an existing colour cannot be added again");
assert(variantAddTargetError({ tracking_mode: "design" }) === null, "colours are added to a design");
assert(String(variantAddTargetError({ tracking_mode: "quantity" })).includes("Quantity-tracked"), "a quantity-tracked item cannot gain colours");
assert(String(variantAddTargetError({ tracking_mode: "labeled", huid: "HUID1" })).includes("Only a design"), "a labeled HUID piece cannot gain colours");
const renamed = renameVariantColour(green, "Olive");
assert(renamed.id === green.id && renamed.barcode === green.barcode && renamed.variant_color === "Olive", "renaming a colour keeps the barcode");
const inactive = deactivateVariant({ ...green, quantity: 3 }, "2026-10-27T00:00:00.000Z");
assert(inactive.barcode === green.barcode && inactive.quantity === 3 && !isVariantActive(inactive), "deactivation keeps the colour identity and stock");
const inactiveSale = applySaleStock([inactive], [{ productId: green.id, pcs: 1 }]);
assert(!inactiveSale.ok, "an inactive colour cannot be sold");
const inactiveLookup = resolveBarcodeForSale([inactive], green.barcode);
assert(inactiveLookup.kind === "product" && inactiveLookup.product.barcode === green.barcode, "barcode lookup still finds an inactive colour");
const labeledSale = applySaleStock([labeled], [{ productId: labeled.id, pcs: 1 }]);
assert(labeledSale.ok && labeledSale.movements[0].productId === labeled.id, "a labeled piece can still be sold");

const lookup = resolveBarcodeForSale([parent, green, maroon, pink], "VAR-GREEN");
assert(lookup.kind === "product" && lookup.product.id === 2, "a colour barcode resolves to that colour");
const parentLookup = resolveBarcodeForSale([parent, green], "DESIGN-1");
assert(parentLookup.kind === "choose-colour", "the design barcode does not pick a colour");

const sales = readFileSync(new URL("../artifacts/api-server/src/routes/sales.ts", import.meta.url), "utf8");
assert(sales.includes('DESIGN_NOT_SELLABLE'), "sales reject a design parent");
assert(sales.includes("variantColor"), "sale lines store the colour");
assert(sales.includes("variant_color"), "stock lock reads the colour");
assert(sales.includes("VARIANT_INACTIVE"), "sales reject an inactive colour");
const exchanges = readFileSync(new URL("../artifacts/api-server/src/routes/exchanges.ts", import.meta.url), "utf8");
assert(exchanges.includes("DESIGN_NOT_SELLABLE"), "exchanges reject a design parent");
assert(exchanges.includes("VARIANT_INACTIVE"), "exchanges reject an inactive colour");
const schema = readFileSync(new URL("../artifacts/api-server/src/lib/startupSchema.ts", import.meta.url), "utf8");
assert(schema.includes("step_141") && schema.includes("deactivated_at"), "deactivation is stored without deleting the colour");
const productRoutes = readFileSync(new URL("../artifacts/api-server/src/routes/products.ts", import.meta.url), "utf8");
assert(productRoutes.includes('"/products/:id/variants"'), "a saved design can receive another colour");
assert(productRoutes.includes("Historical sale_items"), "colour renames do not rewrite historical invoices");
assert(productRoutes.includes("EXISTING_VARIANT_CHANGED"), "adding a colour must leave existing colours unchanged");
const stockAdjust = readFileSync(new URL("../artifacts/api-server/src/routes/stock-adjustments.ts", import.meta.url), "utf8");
assert(stockAdjust.includes("DESIGN_NOT_SELLABLE"), "stock adjustment cannot change the design parent");
const detail = readFileSync(new URL("../artifacts/jewelry-shop/src/pages/products/detail.tsx", import.meta.url), "utf8");
assert(detail.includes("add-colour-form") && detail.includes("adjustVariantStock"), "the design screen can add a colour and open stock adjustment");
const barcodes = readFileSync(new URL("../artifacts/jewelry-shop/src/pages/barcodes.tsx", import.meta.url), "utf8");
assert(barcodes.includes("requiresIndividualLabel"), "label lists skip quantity-tracked items");
const saleNew = readFileSync(new URL("../artifacts/jewelry-shop/src/pages/sales/new.tsx", import.meta.url), "utf8");
assert(saleNew.includes("productDisplayName(it.product, lang)"), "the bill line uses the colour display name");
const catalog = readFileSync(new URL("../artifacts/jewelry-shop/src/pages/products/index.tsx", import.meta.url), "utf8");
assert(catalog.includes("stockQty"), "the design card shows the combined quantity");
const opening = readFileSync(new URL("../artifacts/api-server/src/routes/opening-stock.ts", import.meta.url), "utf8");
assert(opening.includes("DESIGN_NOT_SELLABLE"), "opening stock cannot be added to the design parent");

const roseNow = { ...pink, variant_color: "Rose", name: "Necklace Design A" };
const openingPink = movementProductLabel({
  productName: roseNow.name,
  variantColor: "Rose",
  movementType: "manual_adjustment",
  reason: "Opening stock · Pink",
});
assert(openingPink.name === "Necklace Design A · Pink" && openingPink.color === "Pink", "opening stock keeps the colour from its reason");
const roseAdjustment = movementProductLabel({
  productName: roseNow.name,
  variantColor: "Rose",
  movementType: "manual_adjustment",
  reason: "E2E add one Rose piece",
});
assert(roseAdjustment.name === "Necklace Design A · Rose", "a movement without a snapshot uses the current colour");
const frozen = movementProductLabel({
  productName: roseNow.name,
  variantColor: "Rose",
  labelSnapshot: "Necklace Design A · Pink",
  colorSnapshot: "Pink",
  movementType: "manual_adjustment",
});
assert(frozen.name === "Necklace Design A · Pink", "a stored snapshot is not replaced by a later rename");
const saleLabel = movementProductLabel({
  productName: "Necklace Design A",
  variantColor: "Rose",
  saleDescription: "Necklace Design A · Green",
  saleVariantColor: "Green",
  movementType: "sale",
});
const voidLabel = movementProductLabel({
  productName: "Necklace Design A",
  variantColor: "Rose",
  saleDescription: "Necklace Design A · Green",
  saleVariantColor: "Green",
  movementType: "sale_void",
});
assert(saleLabel.name === voidLabel.name && saleLabel.name === "Necklace Design A · Green", "a sale and its void keep the sale-line colour");
assert(movementProductLabel({ productName: "E2E Small Item Test", movementType: "sale" }).name === "E2E Small Item Test", "a quantity-tracked movement keeps its own name");
assert(movementProductLabel({ productName: "Gold Ring", variantColor: "", movementType: "sale" }).name === "Gold Ring", "a labeled product keeps its own name");
assert(saleDescription(green) === "Necklace Design A · Green", "the current variant name still includes its colour");
const reports = readFileSync(new URL("../artifacts/api-server/src/lib/inventoryReports.ts", import.meta.url), "utf8");
assert(reports.includes("movementProductLabel"), "the stock movement report uses the historical label");
assert(reports.includes("parent.name") && reports.includes("p.variant_color") && reports.includes("m.reason"), "movement search includes the design, colour, and reason");
assert(reports.includes("LIMIT 2000"), "movement report limit is unchanged");
const ledger = readFileSync(new URL("../artifacts/api-server/src/lib/stockLedger.ts", import.meta.url), "utf8");
assert(ledger.includes("productLabel") && ledger.includes("variantColor"), "new movements store the name and colour");
assert(schema.includes("step_142") && schema.includes("step_143") && schema.includes("product_label"), "movement identity columns use the startup migration");

const inactiveRose = { ...pink, id: 8, quantity: 3, variant_color: "Rose", deactivated_at: "2026-10-26T19:00:45.019Z", category: "necklaces" };
const summary = catalogInventorySummary([
  { ...parent, category: "necklaces" },
  { ...green, category: "necklaces" },
  { ...maroon, category: "necklaces" },
  inactiveRose,
  { ...small, category: "earrings" },
  { ...labeled, category: "chains" },
  { id: 7, name: "Sold ring", category: "rings", quantity: 0, huid: "HUID-7", status: "sold", tracking_mode: "labeled" },
]);
assert(summary.available.products === 4, "sellable rows are the three active colours plus the quantity item and the labeled piece, minus the inactive colour and the design");
assert(summary.available.pieces === 3 + 2 + 10 + 1, "pieces add variant quantities and the quantity-tracked units");
assert(summary.sold.products === 1 && summary.sold.pieces === 0, "a sold HUID piece is one product with zero stock");
assert(!Object.values(summary.availableByCategory).some((row) => row.products === 0 && row.pieces !== 0), "category counts stay paired");
assert(catalogCountFor(summary, "available", "necklaces").products === 2, "active necklace colours are separate products");
assert(catalogCountFor(summary, "available", "necklaces").pieces === 5, "inactive necklace stock is left out of the available piece count");
assert(catalogCountFor(summary, "available", "lucky").products === 0 && catalogCountFor(summary, "available", "lucky").pieces === 0, "an empty category is zero");
assert(isSellableCatalogProduct(parent) === false, "a design parent is not a sellable product");
assert(isSellableCatalogProduct(inactiveRose) === false, "a deactivated colour is not available stock");
assert(isSellableCatalogProduct(small) === true, "a quantity-tracked item remains one sellable product");

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
