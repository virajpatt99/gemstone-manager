/**
 * Custom-order fulfilment from New Sale (no DB): the Customised sheet must reuse the order being
 * fulfilled instead of registering a second one, keep drafts as bill_draft (never ready) until
 * sale commit, and abandon sheet-created drafts when the cart line is removed/replaced.
 */
import {
  BILL_DRAFT_STATUS,
  abandonSheetCreatedBillDraft,
  attachCustomisedLineOrder,
  isSheetCreatedBillDraft,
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
  check(
    "fulfil_binds_line_product_for_photos",
    api.calls.patch.length === 1
      && api.calls.patch[0].id === 30
      && api.calls.patch[0].patch.productId === 137
      && api.calls.patch[0].patch.status == null,
    `patches=${JSON.stringify(api.calls.patch)}`,
  );
}

{
  const api = fakeOrderApi(31);
  const id = await attachCustomisedLineOrder(null, 137, { customerId: 25, description: "Ring" }, api.deps);
  check("new_bill_creates_order", id === 31 && api.calls.create.length === 1);
  check("new_bill_order_payload", api.calls.create[0]?.customerId === 25 && api.calls.create[0]?.description === "Ring");
  check(
    "new_bill_order_stays_bill_draft_with_product",
    api.calls.patch.length === 1
      && api.calls.patch[0].id === 31
      && api.calls.patch[0].patch.status === BILL_DRAFT_STATUS
      && api.calls.patch[0].patch.productId === 137,
  );
  check(
    "new_bill_never_marks_ready_before_sale",
    !api.calls.patch.some((p) => p.patch.status === "ready"),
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

{
  const cancelled = [];
  const sheetCreated = new Set([41, 42]);
  check("sheet_created_recognized", isSheetCreatedBillDraft(41, null, sheetCreated));
  check("fulfilment_not_sheet_created", !isSheetCreatedBillDraft(30, 30, sheetCreated));
  check("unknown_id_not_sheet_created", !isSheetCreatedBillDraft(99, null, sheetCreated));

  const abandoned = await abandonSheetCreatedBillDraft(41, {
    fulfilmentOrderId: null,
    sheetCreatedOrderIds: sheetCreated,
    cancelOrder: async (id) => {
      cancelled.push(id);
    },
  });
  check("abandon_cancels_sheet_draft", abandoned.cancelled && cancelled.length === 1 && cancelled[0] === 41);

  const skipFulfil = await abandonSheetCreatedBillDraft(30, {
    fulfilmentOrderId: 30,
    sheetCreatedOrderIds: new Set([30]),
    cancelOrder: async (id) => {
      cancelled.push(id);
    },
  });
  check("abandon_skips_fulfilment_order", !skipFulfil.cancelled && cancelled.length === 1);

  const skipUnknown = await abandonSheetCreatedBillDraft(77, {
    fulfilmentOrderId: null,
    sheetCreatedOrderIds: sheetCreated,
    cancelOrder: async (id) => {
      cancelled.push(id);
    },
  });
  check("abandon_skips_unknown_order", !skipUnknown.cancelled && cancelled.length === 1);
}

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
check(
  "new_sale_passes_fulfilment_to_sheet",
  newSale.includes("fulfilmentOrderAvailableForNextLine(fulfilmentOrderId, lineItems)"),
);
check(
  "new_sale_multi_order_collect",
  newSale.includes("collectLineCustomOrderIds") && newSale.includes("customOrderIds: orderIds"),
);
check("new_sale_abandons_sheet_drafts", newSale.includes("abandonSheetCreatedBillDraft") || newSale.includes("abandonDraftIfSheetCreated"));
check("new_sale_tracks_sheet_created_ids", newSale.includes("sheetCreatedOrderIdsRef"));
check(
  "new_sale_keeps_sibling_drafts",
  !newSale.includes("void abandonDraftIfSheetCreated(previousHeld)"),
);

const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
check(
  "sale_fulfils_bill_draft",
  salesRoute.includes("status IN ('ready', 'in_progress', 'bill_draft', 'requested')")
    || salesRoute.includes("status IN ('ready', 'in_progress', 'bill_draft')"),
);

const i18n = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/i18n.ts"), "utf8");
check("fulfil_hint_all_languages", (i18n.match(/saleCustomisedProductFulfilHint:/g) ?? []).length === 4);
check("bill_draft_i18n", i18n.includes("customOrderStatusBillDraft"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll custom-order fulfilment checks passed");
