/**
 * Custom order status rules and sale-link validation (no DB).
 */
import {
  canTransitionCustomOrderStatus,
  canFulfilCustomOrder,
  canApproveRebill,
  validateCustomOrderSaleLink,
  isCustomOrderStatus,
} from "../artifacts/api-server/src/lib/customOrderRules.ts";
import { isInventoryCatalogProduct } from "../lib/jewellery-items/src/inventoryCatalog.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check("valid_status_requested", isCustomOrderStatus("requested"));
check("invalid_status", !isCustomOrderStatus("shipped"));

check("requested_to_in_progress", canTransitionCustomOrderStatus("requested", "in_progress"));
check("requested_to_fulfilled_denied", !canTransitionCustomOrderStatus("requested", "fulfilled"));
check("fulfilled_locked", !canTransitionCustomOrderStatus("fulfilled", "cancelled"));
check("ready_to_in_progress", canTransitionCustomOrderStatus("ready", "in_progress"));

check("fulfil_ready", canFulfilCustomOrder({ status: "ready", saleId: null }));
check("fulfil_with_sale", !canFulfilCustomOrder({ status: "ready", saleId: 99 }));
check("fulfil_cancelled", !canFulfilCustomOrder({ status: "cancelled", saleId: null }));
check("fulfil_review_blocked", !canFulfilCustomOrder({ status: "fulfilment_review", saleId: 1 }));
check("rebill_when_ready", canFulfilCustomOrder({ status: "ready_for_rebill", saleId: 10, replacementSaleId: null }));
check("rebill_when_already_replaced", !canFulfilCustomOrder({ status: "ready_for_rebill", saleId: 10, replacementSaleId: 99 }));

check(
  "link_customer_match",
  validateCustomOrderSaleLink({ id: 1, customerId: 5, status: "ready", saleId: null }, 5) === null,
);
check(
  "link_customer_mismatch",
  validateCustomOrderSaleLink({ id: 1, customerId: 5, status: "ready", saleId: null }, 6) != null,
);
check(
  "link_already_fulfilled",
  validateCustomOrderSaleLink({ id: 1, customerId: 5, status: "ready", saleId: 10 }, 5) != null,
);

check("bill_only_no_stock_track", !isInventoryCatalogProduct({ origin_type: "bill_only" }));
check("inventory_tracks_stock", isInventoryCatalogProduct({ origin_type: null }));

const salesVoid = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
check("void_uses_inventory_stock", salesVoid.includes("productTracksInventoryStock"));

const invReport = readFileSync(path.join(root, "artifacts/api-server/src/lib/inventoryReports.ts"), "utf8");
check("reports_exclude_bill_only", invReport.includes("'bill_only', 'custom_order'"));

const customOrdersRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/custom-orders.ts"), "utf8");
check("patch_blocks_manual_sale_id", customOrdersRoute.includes("Link a sale by recording"));
check("patch_blocks_direct_fulfilled", customOrdersRoute.includes("Use a sale to fulfil"));
check("list_requires_staff", customOrdersRoute.includes('requireStaff'));
check("delete_requires_management", customOrdersRoute.includes("requireManagement"));
check("approve_rebill_route", customOrdersRoute.includes("approve-rebill"));
check("void_sets_fulfilment_review", readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8").includes("fulfilment_review"));
check("can_approve_rebill", canApproveRebill({ status: "fulfilment_review", replacementSaleId: null }));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll custom-order rule checks passed");
