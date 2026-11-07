/**
 * Multi-order link-sale + explicit sale-line custom-order mapping contracts.
 * No DB / no production writes.
 * Run: node scripts/test-multi-order-link-sale-mapping.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  resolveCustomOrderFulfilmentMappings,
  resolveRetrospectiveLinkSaleItem,
} from "../artifacts/api-server/src/lib/customOrderSaleLink.ts";
import {
  validateRetrospectiveSaleLink,
  validateCustomOrderSaleLink,
  canRetrospectivelyLinkSale,
} from "../artifacts/api-server/src/lib/customOrderRules.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const sale = { id: 50, customerId: 7, status: "completed" };

check(
  "first_order_can_link",
  validateRetrospectiveSaleLink(
    { id: 1, customerId: 7, status: "requested", saleId: null },
    sale,
  ) === null,
);
check(
  "second_order_can_link_same_sale",
  validateRetrospectiveSaleLink(
    { id: 2, customerId: 7, status: "ready", saleId: null },
    sale,
  ) === null,
);

{
  const items = [
    { id: 11, productId: 101, customOrderId: null },
    { id: 12, productId: 202, customOrderId: null },
  ];
  const a = resolveRetrospectiveLinkSaleItem({ requestedSaleItemId: 11, saleItems: items });
  const b = resolveRetrospectiveLinkSaleItem({
    requestedSaleItemId: 12,
    saleItems: [
      { id: 11, productId: 101, customOrderId: 1 },
      { id: 12, productId: 202, customOrderId: null },
    ],
  });
  check("each_order_links_correct_sale_item", !("error" in a) && !("error" in b) && a.productId === 101 && b.productId === 202);
}

check(
  "duplicate_same_order_rejected",
  !canRetrospectivelyLinkSale({ status: "fulfilled", saleId: 50 })
    && validateRetrospectiveSaleLink(
      { id: 1, customerId: 7, status: "fulfilled", saleId: 50 },
      sale,
    ) != null,
);
check(
  "invalid_customer_rejected",
  validateRetrospectiveSaleLink(
    { id: 3, customerId: 99, status: "ready", saleId: null },
    sale,
  ) != null,
);
check(
  "invalid_product_relationship_rejected",
  "error" in resolveRetrospectiveLinkSaleItem({
    requestedSaleItemId: 12,
    orderProductId: 999,
    saleItems: [
      { id: 11, productId: 101, customOrderId: 1 },
      { id: 12, productId: 202, customOrderId: null },
    ],
  }),
);
check(
  "existing_fulfilled_cannot_reassign",
  validateCustomOrderSaleLink(
    { id: 1, customerId: 7, status: "fulfilled", saleId: 50 },
    7,
  ) != null,
);

check(
  "sale_level_without_line_mapping_rejected",
  resolveCustomOrderFulfilmentMappings({
    customOrderIds: [8, 9],
    items: [{ productId: 1 }, { productId: 2 }],
  }).error?.includes("must be set on exactly one sale item") === true,
);
check(
  "incorrect_product_mapping_via_duplicate_line_rejected",
  resolveCustomOrderFulfilmentMappings({
    items: [
      { productId: 1, customOrderId: 8 },
      { productId: 2, customOrderId: 8 },
    ],
  }).error != null,
);
check(
  "missing_sale_item_mapping_rejected",
  resolveCustomOrderFulfilmentMappings({
    customOrderId: 8,
    items: [{ productId: 1 }, { productId: 2 }],
  }).error != null,
);
{
  const ok = resolveCustomOrderFulfilmentMappings({
    customOrderIds: [8, 9],
    items: [
      { productId: 11, customOrderId: 8 },
      { productId: 22, customOrderId: 9 },
    ],
  });
  check(
    "multiple_correctly_mapped_orders",
    ok.error == null
      && ok.mappings.length === 2
      && ok.mappings.find((m) => m.orderId === 8)?.productId === 11
      && ok.mappings.find((m) => m.orderId === 9)?.productId === 22,
  );
}
{
  const legacy = resolveCustomOrderFulfilmentMappings({
    customOrderId: 44,
    items: [{ productId: 77 }],
  });
  check(
    "valid_legacy_single_order",
    legacy.error == null && legacy.mappings[0]?.orderId === 44 && legacy.mappings[0]?.productId === 77,
  );
}

const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const customOrdersRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/custom-orders.ts"), "utf8");
check(
  "failed_mapping_validated_before_txn",
  salesRoute.includes("resolveCustomOrderFulfilmentMappings")
    && salesRoute.indexOf("resolveCustomOrderFulfilmentMappings")
      < salesRoute.indexOf("await db.transaction"),
);
check(
  "fulfilment_requires_mapped_product_no_silent_fallback",
  salesRoute.includes("for (const { orderId: parsedCustomOrderId, productId: bindProductId } of fulfilmentMappings)")
    && !salesRoute.includes("?? (orderRow.product_id != null ? Number(orderRow.product_id) : null)"),
);
check(
  "link_sale_allows_multi_and_binds_item",
  customOrdersRoute.includes("resolveRetrospectiveLinkSaleItem")
    && customOrdersRoute.includes("UPDATE sale_items")
    && !customOrdersRoute.includes("Sale is already linked to another custom order")
    && !customOrdersRoute.includes("alreadyLinkedId"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll multi-order link-sale / mapping checks passed");
