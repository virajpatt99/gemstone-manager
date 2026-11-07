/**
 * Custom order status rules and sale-link validation (no DB).
 */
import {
  canTransitionCustomOrderStatus,
  canFulfilCustomOrder,
  canApproveRebill,
  canOwnerDeleteDraftCustomOrder,
  canOwnerEditDraftCustomOrder,
  isBillableOpenCustomOrder,
  validateCustomOrderSaleLink,
  validateRetrospectiveSaleLink,
  canRetrospectivelyLinkSale,
  classifySaleLinkCandidates,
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
check("fulfil_in_progress", canFulfilCustomOrder({ status: "in_progress", saleId: null }));
check("fulfil_bill_draft", canFulfilCustomOrder({ status: "bill_draft", saleId: null }));
check("fulfil_requested", canFulfilCustomOrder({ status: "requested", saleId: null }));
check("fulfil_with_sale", !canFulfilCustomOrder({ status: "ready", saleId: 99 }));
check("owner_edit_draft_requested", canOwnerEditDraftCustomOrder({ status: "requested", saleId: null }));
check("owner_edit_blocked_when_sale_linked", !canOwnerEditDraftCustomOrder({ status: "requested", saleId: 12 }));
check("owner_edit_blocked_when_fulfilled", !canOwnerEditDraftCustomOrder({ status: "fulfilled", saleId: 12 }));
check("owner_delete_draft_ready", canOwnerDeleteDraftCustomOrder({ status: "ready", saleId: null }));
check("owner_delete_blocked_replacement", !canOwnerDeleteDraftCustomOrder({ status: "ready", replacementSaleId: 3 }));
check("billable_open_in_progress", isBillableOpenCustomOrder({ status: "in_progress", saleId: null }));
check("billable_closed_when_linked", !isBillableOpenCustomOrder({ status: "ready", saleId: 8 }));
check("billable_closed_fulfilled", !isBillableOpenCustomOrder({ status: "fulfilled", saleId: null }));
check(
  "duplicate_bill_blocked",
  validateCustomOrderSaleLink({ id: 1, customerId: 5, status: "fulfilled", saleId: 10 }, 5) != null,
);
check(
  "failed_billing_keeps_order_open",
  canFulfilCustomOrder({ status: "ready", saleId: null })
    && isBillableOpenCustomOrder({ status: "ready", saleId: null }),
);
check("requested_to_bill_draft", canTransitionCustomOrderStatus("requested", "bill_draft"));
check("bill_draft_to_cancelled", canTransitionCustomOrderStatus("bill_draft", "cancelled"));
check("bill_draft_to_ready_denied", !canTransitionCustomOrderStatus("bill_draft", "ready"));
check("bill_draft_status_valid", isCustomOrderStatus("bill_draft"));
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
check("delete_requires_owner", /router\.delete\(\s*"\/custom-orders\/:id"\s*,\s*requireOwner/.test(customOrdersRoute));
check("list_supports_billable_search", customOrdersRoute.includes("billableOnly") && customOrdersRoute.includes("ilike"));
check("patch_owner_draft_fields_gated", customOrdersRoute.includes("touchesOwnerDraftFields") && customOrdersRoute.includes("canOwnerEditDraftCustomOrder"));
check("approve_rebill_route", customOrdersRoute.includes("approve-rebill"));
check("void_sets_fulfilment_review", readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8").includes("fulfilment_review"));
check("can_approve_rebill", canApproveRebill({ status: "fulfilment_review", replacementSaleId: null }));

// Order-first then bill: existing validateCustomOrderSaleLink (create-sale path)
check(
  "order_first_link_ok",
  validateCustomOrderSaleLink({ id: 1, customerId: 5, status: "ready", saleId: null }, 5) === null,
);

// Bill-first then order: retrospective explicit link
check("retro_link_requested", canRetrospectivelyLinkSale({ status: "requested", saleId: null }));
check("retro_link_ready", canRetrospectivelyLinkSale({ status: "ready", saleId: null }));
check("retro_link_already_has_sale", !canRetrospectivelyLinkSale({ status: "ready", saleId: 9 }));
check("retro_link_fulfilled_blocked", !canRetrospectivelyLinkSale({ status: "fulfilled", saleId: null }));
check(
  "retro_link_ok",
  validateRetrospectiveSaleLink(
    { id: 1, customerId: 5, status: "requested", saleId: null },
    { id: 99, customerId: 5, status: "completed" },
  ) === null,
);
check(
  "retro_link_second_order_same_sale_allowed",
  validateRetrospectiveSaleLink(
    { id: 2, customerId: 5, status: "ready", saleId: null },
    { id: 99, customerId: 5, status: "completed" },
  ) === null,
);
check(
  "retro_link_customer_mismatch",
  validateRetrospectiveSaleLink(
    { id: 1, customerId: 5, status: "requested", saleId: null },
    { id: 99, customerId: 6, status: "completed" },
  ) != null,
);
check(
  "retro_link_voided_blocked",
  validateRetrospectiveSaleLink(
    { id: 1, customerId: 5, status: "requested", saleId: null },
    { id: 99, customerId: 5, status: "voided" },
  ) != null,
);
check(
  "retro_link_same_order_already_linked_blocked",
  validateRetrospectiveSaleLink(
    { id: 1, customerId: 5, status: "fulfilled", saleId: 99 },
    { id: 99, customerId: 5, status: "completed" },
  ) != null,
);
check(
  "link_sale_route_binds_sale_item",
  customOrdersRoute.includes("resolveRetrospectiveLinkSaleItem")
    && customOrdersRoute.includes("custom_order_id = ${id}")
    && !customOrdersRoute.includes("Sale is already linked to another custom order"),
);

// Ambiguous candidates must not auto-associate
check("candidates_none", classifySaleLinkCandidates([]).kind === "none");
check("candidates_unique", classifySaleLinkCandidates([{ id: 10 }]).kind === "unique");
const amb = classifySaleLinkCandidates([{ id: 10 }, { id: 11 }]);
check("candidates_ambiguous", amb.kind === "ambiguous" && amb.kind === "ambiguous" && amb.saleIds?.length === 2);

check("link_sale_route_present", customOrdersRoute.includes("link-sale"));
check(
  "link_sale_requires_management",
  customOrdersRoute.includes('"/custom-orders/:id/link-sale", requireManagement'),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll custom-order rule checks passed");
