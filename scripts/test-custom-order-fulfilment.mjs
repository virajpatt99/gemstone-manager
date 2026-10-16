/**
 * Custom-order fulfilment from New Sale (no DB): the Customised sheet must reuse the order being
 * fulfilled instead of registering a second one, and the sale must keep the original order ID.
 */
import {
  attachCustomisedLineOrder,
  parseFulfilmentOrderId,
  resolveSaleCustomOrderId,
} from "../artifacts/jewelry-shop/src/lib/customOrderFulfilment.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

function fakeOrderApi(nextId) {
  const calls = { create: [], patch: [] };
  return {
    calls,
    deps: {
      createOrder: async (payload) => {
        calls.create.push(payload);
        return nextId;
      },
      patchOrder: async (id, patch) => {
        calls.patch.push({ id, patch });
      },
    },
  };
}

check("parse_fulfilment_id", parseFulfilmentOrderId("?customOrderId=30") === 30);
check("parse_no_param", parseFulfilmentOrderId("") === null);
check("parse_zero_rejected", parseFulfilmentOrderId("?customOrderId=0") === null);
check("parse_negative_rejected", parseFulfilmentOrderId("?customOrderId=-4") === null);
check("parse_garbage_rejected", parseFulfilmentOrderId("?customOrderId=abc") === null);

{
  const api = fakeOrderApi(31);
  const id = await attachCustomisedLineOrder(30, 137, { customerId: 25, description: "Ring" }, api.deps);
  check("fulfil_reuses_original_order", id === 30, `id=${id}`);
  check("fulfil_creates_no_order", api.calls.create.length === 0, `creates=${api.calls.create.length}`);
  check("fulfil_does_not_touch_order_before_sale", api.calls.patch.length === 0, `patches=${api.calls.patch.length}`);
}

{
  const api = fakeOrderApi(31);
  const id = await attachCustomisedLineOrder(null, 137, { customerId: 25, description: "Ring" }, api.deps);
  check("new_bill_creates_order", id === 31 && api.calls.create.length === 1);
  check("new_bill_order_payload", api.calls.create[0]?.customerId === 25 && api.calls.create[0]?.description === "Ring");
  check(
    "new_bill_order_to_ready_with_product",
    api.calls.patch.length === 2
      && api.calls.patch[0].id === 31
      && api.calls.patch[0].patch.status === "in_progress"
      && api.calls.patch[0].patch.productId === 137
      && api.calls.patch[1].patch.status === "ready",
  );
}

{
  const failing = {
    createOrder: async () => {
      throw new Error("Customer not found");
    },
    patchOrder: async () => undefined,
  };
  let message = "";
  try {
    await attachCustomisedLineOrder(undefined, 137, {}, failing);
  } catch (err) {
    message = err.message;
  }
  check("new_bill_create_error_propagates", message === "Customer not found");
}

check("sale_keeps_fulfilment_order", resolveSaleCustomOrderId(30, 30, 31) === 30);
check("sale_keeps_fulfilment_without_ref", resolveSaleCustomOrderId(30, null, 31) === 30);
check("ordinary_bill_uses_sheet_order", resolveSaleCustomOrderId(null, null, 31) === 31);
check("ordinary_bill_keeps_current_when_no_sheet_order", resolveSaleCustomOrderId(null, 12, undefined) === 12);

const sheet = readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/SaleAddProductSheet.tsx"), "utf8");
check("sheet_uses_attach_helper", sheet.includes("attachCustomisedLineOrder(") && sheet.includes("fulfilmentOrderId,"));
check(
  "sheet_no_direct_order_creation",
  !/await\s+createCustomOrderForBill\(/.test(sheet),
  "createCustomOrderForBill must only be reached through attachCustomisedLineOrder",
);
check("sheet_fulfil_hint", sheet.includes("saleCustomisedProductFulfilHint"));

const newSale = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
check("new_sale_parses_fulfilment_id", newSale.includes("parseFulfilmentOrderId(window.location.search)"));
check("new_sale_passes_fulfilment_to_sheet", newSale.includes("fulfilmentOrderId={fulfilmentOrderId}"));
check("new_sale_guards_order_id", newSale.includes("resolveSaleCustomOrderId("));
check(
  "new_sale_no_unguarded_overwrite",
  !/customOrderIdRef\.current\s*=\s*meta\.customOrderId/.test(newSale),
);

const i18n = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/i18n.ts"), "utf8");
check("fulfil_hint_all_languages", (i18n.match(/saleCustomisedProductFulfilHint:/g) ?? []).length === 4);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll custom-order fulfilment checks passed");
