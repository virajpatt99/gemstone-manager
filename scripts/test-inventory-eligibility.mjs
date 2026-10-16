/**
 * Inventory eligibility helpers (no DB).
 */
import {
  hasMaterialOriginTraceability,
  quantityEditBlockedReason,
} from "../artifacts/api-server/src/lib/inventoryEligibility.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

check("ordinary_product", hasMaterialOriginTraceability({ origin_type: null }) === false);
check("material_lot_origin", hasMaterialOriginTraceability({ origin_type: "material_lot" }) === true);
check("material_refinement_origin", hasMaterialOriginTraceability({ origin_type: "material_refinement" }) === true);
check("source_lot_id", hasMaterialOriginTraceability({ source_material_lot_id: 42 }) === true);

check("ordinary_edit_allowed", quantityEditBlockedReason({ origin_type: null }) === null);
check("material_edit_blocked", quantityEditBlockedReason({ origin_type: "material_lot" }) !== null);
check("bill_only_edit_blocked", quantityEditBlockedReason({ origin_type: "bill_only" }) !== null);

if (failed) {
  console.error(`FAILED: ${failed}`);
  process.exit(1);
}
console.log("ALL_INVENTORY_ELIGIBILITY_CHECKS_PASS");
