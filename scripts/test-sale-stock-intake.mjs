/**
 * Unit tests for in-bill stock intake helpers (no database I/O).
 * Run: node scripts/test-sale-stock-intake.mjs
 */
import {
  BILLING_STOCK_REASON,
  computeAdjustmentPhysicalCount,
  isMaterialOriginProduct,
  productNeedsStockBeforeSale,
  shouldUseStockAdjustmentAfterOpeningFailure,
} from "../artifacts/jewelry-shop/src/lib/saleStockIntake.ts";

let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

check("billing_reason_length", BILLING_STOCK_REASON.length >= 3);
check(
  "opening_failure_movements",
  shouldUseStockAdjustmentAfterOpeningFailure("Product already has stock movement history"),
);
check(
  "opening_failure_has_opening",
  shouldUseStockAdjustmentAfterOpeningFailure("Opening stock has already been recorded for this product"),
);
check(
  "opening_failure_material",
  !shouldUseStockAdjustmentAfterOpeningFailure("Products created from material cannot receive opening stock"),
);
check("adjust_from_zero", computeAdjustmentPhysicalCount(0, 2) === 2);
check("adjust_additive", computeAdjustmentPhysicalCount(1, 3) === 4);
check("adjust_negative_add_clamped", computeAdjustmentPhysicalCount(0, -1) === 0);
check("material_lot_origin", isMaterialOriginProduct({ source_material_lot_id: 5 }));
check("material_refinement_origin", isMaterialOriginProduct({ origin_type: "material_refinement" }));
check("manual_product", !isMaterialOriginProduct({ origin_type: null }));
check("needs_stock_zero", productNeedsStockBeforeSale({ quantity: 0, status: "sold" }));
check("needs_stock_in_stock", !productNeedsStockBeforeSale({ quantity: 2, status: "in_stock" }));
check("needs_stock_sold_status", productNeedsStockBeforeSale({ quantity: 0, status: "sold" }));

if (failed > 0) {
  console.error(`FAILED: ${failed} check(s)`);
  process.exit(1);
}

console.log("ALL_SALE_STOCK_INTAKE_CHECKS_PASS");
