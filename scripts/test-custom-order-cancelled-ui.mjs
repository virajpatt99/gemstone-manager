/**
 * Contract tests: cancelled custom orders stay immutable; UI offers recreate + edit for open statuses.
 * No DB / no production writes.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCustomOrderPrefillFromOrder,
  canEditCustomOrderFields,
  isCustomOrderTerminalLocked,
  storeCustomOrderPrefill,
  consumeCustomOrderPrefill,
  CUSTOM_ORDER_PREFILL_KEY,
} from "../artifacts/jewelry-shop/src/lib/customOrderPrefill.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check("cancelled_terminal", isCustomOrderTerminalLocked("cancelled"));
check("fulfilled_terminal", isCustomOrderTerminalLocked("fulfilled"));
check("requested_not_terminal", !isCustomOrderTerminalLocked("requested"));
check("requested_editable", canEditCustomOrderFields("requested"));
check("in_progress_editable", canEditCustomOrderFields("in_progress"));
check("ready_editable", canEditCustomOrderFields("ready"));
check("cancelled_not_editable", !canEditCustomOrderFields("cancelled"));
check("fulfilled_not_editable", !canEditCustomOrderFields("fulfilled"));

const memory = new Map();
globalThis.sessionStorage = {
  setItem: (k, v) => memory.set(k, String(v)),
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  removeItem: (k) => memory.delete(k),
};

const built = buildCustomOrderPrefillFromOrder({
  id: 1,
  customerId: 399,
  description: "Fensi Soniyo",
  purity: "20K",
  netWeight: "20.13",
  grossWeight: "21.00",
  makingChargeType: "fixed",
  makingChargeValue: "500",
  agreedPrice: null,
  notes: "test note",
  category: "rings",
  metalType: "gold",
  status: "cancelled",
});
check("build_prefill_keeps_making_and_gross", built.makingChargeValue === "500" && built.grossWeight === "21.00" && built.notes === "test note");
check("build_prefill_does_not_copy_status", !("status" in built));

storeCustomOrderPrefill(built);
check("prefill_stored", memory.has(CUSTOM_ORDER_PREFILL_KEY));
const draft = consumeCustomOrderPrefill();
check(
  "prefill_consume_fields",
  draft?.description === "Fensi Soniyo"
    && draft?.customerId === 399
    && draft?.purity === "20K"
    && draft?.makingChargeType === "fixed"
    && draft?.grossWeight === "21.00",
);
check("prefill_consumed_once", consumeCustomOrderPrefill() === null);

const route = readFileSync(path.join(root, "artifacts/api-server/src/routes/custom-orders.ts"), "utf8");
check("api_blocks_cancelled_patch", route.includes('existing.status === "fulfilled" || existing.status === "cancelled"'));
check("api_409_cannot_edit", route.includes("This order cannot be edited in its current status"));
check(
  "api_post_require_staff_for_bill_flow",
  /router\.post\(\s*"\/custom-orders"\s*,\s*requireStaff/.test(route)
    && !/router\.post\(\s*"\/custom-orders"\s*,\s*requireOwner/.test(route),
);
check("api_patch_owner_only_fields", route.includes("touchesOwnerOnlyFields") && route.includes('role !== "owner"'));

const detail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/detail.tsx"), "utf8");
check("detail_recreate_action", detail.includes("custom-order-recreate") && detail.includes("customOrderCreateFromDetails"));
check("detail_cancelled_hint", detail.includes("customOrderCancelledImmutableHint"));
check("detail_edit_for_open", detail.includes("custom-order-edit") && detail.includes("canEditCustomOrderFields"));
check("detail_recreate_owner_only", detail.includes("isOwner && order.status === \"cancelled\""));
check("detail_edit_owner_only", detail.includes("isOwner && fieldsEditable"));
check("detail_no_fake_cancelled_status_button_loop", !detail.includes('return [order.status, ...next'));

const indexPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/index.tsx"), "utf8");
check("index_new_owner_only", indexPage.includes("isOwner") && indexPage.includes("customOrderNew"));

const news = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/new.tsx"), "utf8");
check("new_page_owner_redirect", news.includes("useAuth") && news.includes('navigate("/custom-orders")'));
check("new_submit_owner_guard", news.includes("if (!isOwner)"));
check("new_consumes_prefill", news.includes("consumeCustomOrderPrefill"));
check("new_uses_customer_sheet", news.includes("CustomerSelectSheet"));
check("new_prefills_making_charge", news.includes("makingChargeValue") && news.includes("makingChargeType"));
check("new_prefills_gross_weight", news.includes("grossWeight"));
check("new_submit_only_on_button", news.includes('data-testid="custom-order-submit"') && !news.includes("useEffect(() => { void submit()"));
check("detail_uses_build_prefill", detail.includes("buildCustomOrderPrefillFromOrder"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll custom-order cancelled/edit UI checks passed");
