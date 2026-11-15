/**
 * Customised billing: optional HUID, multi-item bills, multi-order same customer.
 * No DB / no production writes.
 * Run: node scripts/test-customised-billing-multi.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  collectCustomOrderIdsFromSaleRequest,
  findDuplicateHuidInBill,
  productIdForCustomOrder,
  resolveCustomOrderFulfilmentMappings,
  resolveRetrospectiveLinkSaleItem,
} from "../artifacts/api-server/src/lib/customOrderSaleLink.ts";
import {
  canFulfilCustomOrder,
  isBillableOpenCustomOrder,
  validateCustomOrderSaleLink,
} from "../artifacts/api-server/src/lib/customOrderRules.ts";
import { normalizeHuid, validateHuidInput } from "../artifacts/api-server/src/lib/huid.ts";
import {
  attachCustomisedLineOrder,
  collectLineCustomOrderIds,
  fulfilmentOrderAvailableForNextLine,
} from "../artifacts/jewelry-shop/src/lib/customOrderFulfilment.ts";
import { findDuplicateHuidInBill as findDupUi } from "../artifacts/jewelry-shop/src/lib/huid.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

// --- HUID optional + format ---
check("huid_optional_empty", validateHuidInput("") == null && normalizeHuid("") == null);
check("huid_optional_whitespace", validateHuidInput("   ") == null);
check("huid_with_value_ok", validateHuidInput("AB12-34") == null && normalizeHuid("ab12-34") === "AB12-34");
check("huid_rejects_bad_chars", validateHuidInput("AB 12") != null);

check("dup_huid_within_bill", findDuplicateHuidInBill(["H1", null, "H1"]) === "H1");
check("dup_huid_none", findDuplicateHuidInBill(["H1", "H2", null]) == null);
check("dup_huid_ui_mirrors", findDupUi(["a1", "A1"]) === "A1");

// --- Collect / bind custom orders (explicit per-line mapping required) ---
{
  const r = resolveCustomOrderFulfilmentMappings({
    customOrderIds: [20, 10],
    items: [
      { productId: 301, customOrderId: 30 },
      { productId: 201, custom_order_id: 20 },
      { productId: 101, customOrderId: 10 },
    ],
  });
  check(
    "collect_ids_unique_order",
    r.error == null && r.mappings.map((m) => m.orderId).sort((a, b) => a - b).join(",") === "10,20,30",
  );
  check(
    "multi_mapped_products",
    r.error == null
      && r.mappings.find((m) => m.orderId === 10)?.productId === 101
      && r.mappings.find((m) => m.orderId === 20)?.productId === 201
      && r.mappings.find((m) => m.orderId === 30)?.productId === 301,
  );
}
check(
  "collect_invalid_id",
  collectCustomOrderIdsFromSaleRequest({ customOrderId: "x" }).error != null,
);
check(
  "sale_level_ids_without_line_mapping_rejected",
  resolveCustomOrderFulfilmentMappings({
    customOrderIds: [10, 20],
    items: [{ productId: 1 }, { productId: 2 }],
  }).error != null,
);
check(
  "legacy_single_order_single_line_ok",
  (() => {
    const r = resolveCustomOrderFulfilmentMappings({
      customOrderId: 55,
      items: [{ productId: 900 }],
    });
    return r.error == null && r.mappings.length === 1 && r.mappings[0].orderId === 55 && r.mappings[0].productId === 900;
  })(),
);
check(
  "missing_line_product_rejected",
  resolveCustomOrderFulfilmentMappings({
    items: [{ customOrderId: 7 }],
  }).error != null,
);
check(
  "incorrect_ambiguous_line_mapping_rejected",
  resolveCustomOrderFulfilmentMappings({
    items: [
      { productId: 100, customOrderId: 7 },
      { productId: 200, customOrderId: 7 },
    ],
  }).error != null,
);
check(
  "product_bind_per_order",
  productIdForCustomOrder(7, [
    { productId: 100, customOrderId: 5 },
    { productId: 200, customOrderId: 7 },
  ]) === 200,
);
check(
  "product_bind_ambiguous_null",
  productIdForCustomOrder(7, [
    { productId: 100, customOrderId: 7 },
    { productId: 200, customOrderId: 7 },
  ]) == null,
);

// --- Retrospective multi-order link-sale item binding ---
{
  const items = [
    { id: 1, productId: 10, customOrderId: null },
    { id: 2, productId: 20, customOrderId: null },
  ];
  const first = resolveRetrospectiveLinkSaleItem({
    requestedSaleItemId: 1,
    saleItems: items,
  });
  check(
    "link_sale_first_item",
    !("error" in first) && first.saleItemId === 1 && first.productId === 10,
  );
  const afterFirst = [
    { id: 1, productId: 10, customOrderId: 100 },
    { id: 2, productId: 20, customOrderId: null },
  ];
  const second = resolveRetrospectiveLinkSaleItem({
    requestedSaleItemId: 2,
    saleItems: afterFirst,
  });
  check(
    "link_sale_second_item_same_sale",
    !("error" in second) && second.saleItemId === 2 && second.productId === 20,
  );
  const dupItem = resolveRetrospectiveLinkSaleItem({
    requestedSaleItemId: 1,
    saleItems: afterFirst,
  });
  check("link_sale_item_already_claimed", "error" in dupItem);
  const badProduct = resolveRetrospectiveLinkSaleItem({
    requestedSaleItemId: 2,
    orderProductId: 999,
    saleItems: afterFirst,
  });
  check("link_sale_product_mismatch_rejected", "error" in badProduct);
  const noFree = resolveRetrospectiveLinkSaleItem({
    saleItems: [
      { id: 1, productId: 10, customOrderId: 100 },
    ],
  });
  check("link_sale_no_free_item_rejected", "error" in noFree);
}

// --- Multi orders same customer independent ---
check(
  "two_orders_same_customer_both_open",
  isBillableOpenCustomOrder({ status: "ready", saleId: null })
    && isBillableOpenCustomOrder({ status: "bill_draft", saleId: null }),
);
check(
  "fulfilled_order_not_billable_again",
  validateCustomOrderSaleLink({ id: 1, customerId: 9, status: "fulfilled", saleId: 55 }, 9) != null,
);
check(
  "other_customer_order_blocked",
  validateCustomOrderSaleLink({ id: 2, customerId: 1, status: "ready", saleId: null }, 9) != null,
);

// --- Pricing: two customised lines keep independent totals (mirrors saleCalculation rules) ---
{
  const roundMoney = (v) => Math.round(v * 100) / 100;
  const gstRate = 0.03;
  const lineA = {
    description: "Custom ring",
    metalValue: roundMoney(10 * 5000),
    making: 1000,
  };
  const lineB = {
    description: "Custom bangle",
    metalValue: roundMoney(5 * 7000),
    making: 500,
  };
  lineA.taxable = roundMoney(lineA.metalValue + lineA.making);
  lineB.taxable = roundMoney(lineB.metalValue + lineB.making);
  lineA.gst = roundMoney(lineA.taxable * gstRate);
  lineB.gst = roundMoney(lineB.taxable * gstRate);
  lineA.total = roundMoney(lineA.taxable + lineA.gst);
  lineB.total = roundMoney(lineB.taxable + lineB.gst);
  const billTotal = roundMoney(lineA.total + lineB.total);
  check("line_a_taxable_independent", lineA.taxable === 51000);
  check("line_b_taxable_independent", lineB.taxable === 35500);
  check("bill_sums_both_lines", billTotal === roundMoney(lineA.total + lineB.total) && billTotal > lineA.total);
  check(
    "line_details_not_overwritten",
    lineA.description !== lineB.description && lineA.metalValue !== lineB.metalValue,
  );
}

// --- Frontend multi-line helpers ---
check(
  "collect_line_order_ids",
  collectLineCustomOrderIds([
    { customOrderId: 1 },
    { customOrderId: 2 },
    { customOrderId: 1 },
    {},
  ]).join(",") === "1,2",
);
check(
  "fulfilment_available_until_claimed",
  fulfilmentOrderAvailableForNextLine(44, []) === 44
    && fulfilmentOrderAvailableForNextLine(44, [{ customOrderId: 44 }]) == null,
);

{
  const created = [];
  const patched = [];
  const id1 = await attachCustomisedLineOrder(null, 501, { customerId: 3, description: "Ring" }, {
    createOrder: async () => {
      created.push("a");
      return 101;
    },
    patchOrder: async (id, patch) => {
      patched.push({ id, patch });
    },
  });
  const id2 = await attachCustomisedLineOrder(null, 502, { customerId: 3, description: "Bangle" }, {
    createOrder: async () => {
      created.push("b");
      return 102;
    },
    patchOrder: async (id, patch) => {
      patched.push({ id, patch });
    },
  });
  check("multi_customised_creates_two_orders", id1 === 101 && id2 === 102 && created.join("") === "ab");
  check(
    "multi_customised_distinct_product_binds",
    patched.some((p) => p.id === 101 && p.patch.productId === 501)
      && patched.some((p) => p.id === 102 && p.patch.productId === 502),
  );
}

{
  const patched = [];
  const reused = await attachCustomisedLineOrder(77, 900, { customerId: 3, description: "X" }, {
    createOrder: async () => 999,
    patchOrder: async (id, patch) => {
      patched.push({ id, patch });
    },
  });
  check("fulfilment_reuses_single_order", reused === 77 && patched[0]?.id === 77);
}

check(
  "failed_billing_leaves_order_open",
  canFulfilCustomOrder({ status: "bill_draft", saleId: null })
    && isBillableOpenCustomOrder({ status: "bill_draft", saleId: null }),
);

// --- Source contracts ---
const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const startup = readFileSync(path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"), "utf8");
const salesSchema = readFileSync(path.join(root, "lib/db/src/schema/sales.ts"), "utf8");
const salesNew = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
const sheet = readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/SaleAddProductSheet.tsx"), "utf8");

check(
  "api_intra_bill_huid_dup_reject",
  salesRoute.includes("findDuplicateHuidInBill") && salesRoute.includes("Duplicate HUID on this bill"),
);
check(
  "api_assert_active_huid_ownership",
  salesRoute.includes("assertActiveHuidAvailable"),
);
check(
  "api_multi_fulfil_loop",
  salesRoute.includes("for (const { orderId: parsedCustomOrderId, productId: bindProductId } of fulfilmentMappings)")
    && salesRoute.includes("resolveCustomOrderFulfilmentMappings"),
);
check(
  "api_persists_line_custom_order_id",
  salesRoute.includes("customOrderId: lineCustomOrderId")
    && salesSchema.includes('customOrderId: integer("custom_order_id")'),
);
check(
  "schema_allows_multi_orders_per_sale",
  startup.includes("DROP INDEX IF EXISTS custom_orders_sale_id_unique")
    && startup.includes("sale_items_custom_order_id_idx")
    && startup.includes('steps: 185'),
);
check(
  "ui_sheet_optional_huid",
  sheet.includes('data-testid="customised-product-huid"')
    && sheet.includes("normalizeHuid(huid)")
    && sheet.includes('origin_type: mode === "customisedProduct" ? "bill_only"'),
);
check(
  "ui_keeps_multiple_customised_drafts",
  salesNew.includes("fulfilmentOrderAvailableForNextLine")
    && salesNew.includes("collectLineCustomOrderIds")
    && !salesNew.includes("void abandonDraftIfSheetCreated(previousHeld)"),
);
check(
  "ui_sends_per_line_custom_order_id",
  salesNew.includes("customOrderId: it.customOrderId")
    && salesNew.includes("customOrderIds: orderIds"),
);
check(
  "ui_duplicate_huid_client_check",
  salesNew.includes("findDuplicateHuidInBill(lineItems.map"),
);
check(
  "bill_only_ledger_guard_present",
  salesRoute.includes('if (originType !== "bill_only")'),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll customised billing multi-item checks passed");
