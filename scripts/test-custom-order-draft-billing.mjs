/**
 * Focused contract checks for custom-order draft edit/delete, multi-order customers,
 * billing search/reuse, post-success link, and failed-billing non-update.
 * No DB / no production writes.
 */
import {
  canFulfilCustomOrder,
  canOwnerDeleteDraftCustomOrder,
  canOwnerEditDraftCustomOrder,
  isBillableOpenCustomOrder,
  validateCustomOrderSaleLink,
} from "../artifacts/api-server/src/lib/customOrderRules.ts";
import {
  attachCustomisedLineOrder,
  resolveSaleCustomOrderId,
} from "../artifacts/jewelry-shop/src/lib/customOrderFulfilment.ts";
import {
  canDeleteDraftCustomOrder,
  canEditCustomOrderFields,
} from "../artifacts/jewelry-shop/src/lib/customOrderPrefill.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const route = readFileSync(path.join(root, "artifacts/api-server/src/routes/custom-orders.ts"), "utf8");
const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const schema = readFileSync(path.join(root, "lib/db/src/schema/custom-orders.ts"), "utf8");
const startup = readFileSync(path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"), "utf8");
const salesNew = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
const detail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/detail.tsx"), "utf8");

// Permissions: owner-only draft edit/delete on API
check("api_delete_require_owner", /router\.delete\(\s*"\/custom-orders\/:id"\s*,\s*requireOwner/.test(route));
check("api_patch_owner_draft_gate", route.includes("touchesOwnerDraftFields") && route.includes('role !== "owner"'));
check("api_delete_eligibility", route.includes("canOwnerDeleteDraftCustomOrder"));
check("ui_edit_owner_and_unlinked", detail.includes("fieldsEditable") && detail.includes("canDeleteDraftCustomOrder"));
check("ui_remove_owner_only", detail.includes("canRemoveDraft") && detail.includes('method: "DELETE"'));

// Linked-record guards
check("edit_denied_when_sale_linked", !canOwnerEditDraftCustomOrder({ status: "ready", saleId: 44 }));
check("delete_denied_when_sale_linked", !canOwnerDeleteDraftCustomOrder({ status: "bill_draft", saleId: 44 }));
check("delete_denied_when_replacement", !canOwnerDeleteDraftCustomOrder({ status: "ready", replacementSaleId: 9 }));
check("ui_delete_mirrors_backend", !canDeleteDraftCustomOrder({ status: "ready", saleId: 1 }));
check("ui_edit_fields_draft_only", canEditCustomOrderFields("requested") && !canEditCustomOrderFields("fulfilled"));

// Multiple orders per customer (no unique customer constraint)
check("schema_no_unique_customer", !schema.includes("unique(") || !/customerId:[\s\S]{0,80}unique/.test(schema));
check("startup_customer_index_not_unique", startup.includes("custom_orders_customer_id_idx") && !startup.includes("custom_orders_customer_id_unique"));
check(
  "two_open_orders_same_customer_both_billable",
  isBillableOpenCustomOrder({ status: "requested", saleId: null })
    && isBillableOpenCustomOrder({ status: "in_progress", saleId: null }),
);

// Billing search / reuse
check("list_billable_only_filter", route.includes("billableOnly") && route.includes("'requested', 'in_progress', 'ready', 'bill_draft'"));
check("list_search_q", route.includes("const { status, customerId, q, billableOnly }") || route.includes("q, billableOnly"));
check("sales_ui_search_billable", salesNew.includes('billableOnly: "1"') && salesNew.includes("customOrderSearchPh"));
check("sales_ui_select_reuses_id", salesNew.includes("setFulfilmentOrderId(orderId)") && salesNew.includes("customOrderIdRef.current = orderId"));

{
  const calls = { create: 0, patch: [] };
  const reused = await attachCustomisedLineOrder(77, 501, { customerId: 3, description: "Bangle" }, {
    createOrder: async () => {
      calls.create += 1;
      return 999;
    },
    patchOrder: async (id, patch) => {
      calls.patch.push({ id, patch });
    },
  });
  check("reuse_keeps_original_id", reused === 77);
  check("reuse_creates_no_duplicate", calls.create === 0);
  check(
    "sale_resolve_prefers_fulfilment",
    resolveSaleCustomOrderId(77, 12, 999) === 77,
  );
}

// Post-success update only (inside sale transaction after create)
check(
  "sale_links_after_create_in_txn",
  salesRoute.includes("fulfilmentMappings")
    && salesRoute.includes("FOR UPDATE")
    && salesRoute.includes("resolveCustomOrderFulfilmentMappings"),
);
check("sale_sets_fulfilled_on_success", salesRoute.includes("status = 'fulfilled'") && salesRoute.includes("sale_id = ${created.id}"));
check(
  "sale_link_guards_prevent_double_bill",
  salesRoute.includes("AND sale_id IS NULL")
    && salesRoute.includes("AND replacement_sale_id IS NULL")
    && salesRoute.includes("validateCustomOrderSaleLink"),
);
check(
  "validate_blocks_second_bill",
  validateCustomOrderSaleLink({ id: 2, customerId: 1, status: "ready", saleId: 55 }, 1) != null,
);
check(
  "failed_billing_order_still_open",
  canFulfilCustomOrder({ status: "ready", saleId: null })
    && isBillableOpenCustomOrder({ status: "ready", saleId: null }),
);
check(
  "open_order_not_prematurely_fulfilled_by_patch",
  route.includes("Use a sale to fulfil this order"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll custom-order draft/billing checks passed");
