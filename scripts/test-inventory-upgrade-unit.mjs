/**
 * Unit/static checks for the jewellery inventory upgrade (no DB writes).
 *   npx tsx ./test-inventory-upgrade-unit.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeSaleLineItem, roundMoney } from "../artifacts/api-server/src/lib/saleCalculation.ts";
import { PRICING_FIXED_DESIGN_PRICE, PRICING_METAL_PLUS_MAKING } from "../lib/jewellery-items/src/index.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
};

const newPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/products/new.tsx"), "utf8");
const detailPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/products/detail.tsx"), "utf8");
const salesPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
const productsRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/products.ts"), "utf8");
const coDetail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/detail.tsx"), "utf8");
const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const productImagesLib = readFileSync(path.join(root, "artifacts/api-server/src/lib/productImages.ts"), "utf8");
const handoverSnapLib = readFileSync(path.join(root, "artifacts/api-server/src/lib/handoverImageSnapshot.ts"), "utf8");

check("create_ui_has_no_fixed_design_controls", !newPage.includes("PRICING_FIXED_DESIGN_PRICE") && newPage.includes("PRICING_METAL_PLUS_MAKING"));
check("create_ui_has_multi_piece_mode", newPage.includes("multiPieceMode") && newPage.includes("multiPieceToggle"));
check("create_ui_always_shows_making_charge", newPage.includes("makingCharge") && newPage.includes("designMetalMakingHint"));
check("detail_can_restore_metal_making", detailPage.includes("restoreMetalMaking") && detailPage.includes("legacyFixedDesignNotice"));
check("detail_has_primary_photo_controls", detailPage.includes("/images/") && detailPage.includes("primary") && detailPage.includes("removePhoto"));
check("api_blocks_new_fixed_design", productsRoute.includes("NEW_FIXED_DESIGN_PRICE_BLOCKED"));
check("api_has_set_primary_route", productsRoute.includes("/images/:imageId/primary"));
check("sales_shows_scan_preview_photo", salesPage.includes("sale-scan-preview") && salesPage.includes("primaryPhotoUrl"));
check("custom_order_prefers_handover_snapshot", coDetail.includes("handoverImageUrl") || coDetail.includes("handover_image_url"));
check("fulfilment_copies_immutable_handover", salesRoute.includes("snapshotHandoverImageFromUrl"));
check("gallery_delete_guards_handover_refs", productImagesLib.includes("isUrlReferencedByHandoverSnapshot"));
check("handover_prefix_is_order_scoped", handoverSnapLib.includes("handovers/") && handoverSnapLib.includes("handoverImagePathPrefix"));

const metal = computeSaleLineItem({
  pcs: 1,
  netWeight: "0.400",
  makingChargeType: "fixed",
  makingChargeValue: "750",
  productWeight: "0.400",
  pricingMode: PRICING_METAL_PLUS_MAKING,
}, 11000);
check(
  "design_colour_uses_metal_plus_making",
  metal.valid
    && metal.pricingMode === PRICING_METAL_PLUS_MAKING
    && metal.metalValue === 4400
    && metal.makingChargeAmount === 750
    && metal.taxableValue === 5150
    && metal.gstAmount === roundMoney(5150 * 0.03),
  `${metal.metalValue} ${metal.makingChargeAmount} ${metal.taxableValue}`,
);

const legacyFixed = computeSaleLineItem({
  pcs: 2,
  netWeight: "0.400",
  pricingMode: PRICING_FIXED_DESIGN_PRICE,
  designPrice: "7000",
  productWeight: "0.400",
}, 11000);
check(
  "legacy_fixed_calc_still_supported",
  legacyFixed.valid
    && legacyFixed.pricingMode === PRICING_FIXED_DESIGN_PRICE
    && legacyFixed.metalValue === 0
    && legacyFixed.makingChargeAmount === 0
    && legacyFixed.taxableValue === 14000,
  `${legacyFixed.taxableValue}`,
);

if (failed) {
  console.error(`INVENTORY_UPGRADE_UNIT_FAIL ${failed}`);
  process.exit(1);
}
console.log("INVENTORY_UPGRADE_UNIT_PASS");
