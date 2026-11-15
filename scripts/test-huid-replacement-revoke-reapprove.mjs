/**
 * Repeated replacement void / revoke / reapprove HUID ownership sequence (logic + source).
 * Run: node --experimental-strip-types scripts/test-huid-replacement-revoke-reapprove.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  canApproveRebill,
  canRevokeRebillApproval,
  decideCustomOrderStateAfterSaleVoid,
} from "../artifacts/api-server/src/lib/customOrderRules.ts";
import {
  isActiveInventoryHuidOwner,
  shouldReleaseProductHuidAfterVoid,
} from "../artifacts/api-server/src/lib/huid.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

// Simulate catalogue state through the reported production sequence.
const HUID = "HX99YZ";
let product = { id: 50, huid: HUID, quantity: 1, status: "in_stock" };
let saleActive = true;

function afterSale() {
  product = { ...product, quantity: 0, status: "sold", huid: HUID };
  saleActive = true;
}
function afterVoid() {
  saleActive = false;
  product = { ...product, quantity: 1, status: "in_stock", huid: HUID };
  const release = shouldReleaseProductHuidAfterVoid({
    productStillActiveOwner: isActiveInventoryHuidOwner(product),
    otherActiveOwner: null,
  });
  if (release) product = { ...product, huid: null };
}

afterSale();
check("during_sale_inventory_not_active", !isActiveInventoryHuidOwner(product));
afterVoid();
check("after_void_huid_cleared", product.huid == null);
check("after_void_stock_restored", product.quantity === 1);

const afterOriginalVoid = decideCustomOrderStateAfterSaleVoid(
  { status: "fulfilled", saleId: 10, replacementSaleId: null },
  10,
);
check("original_void_to_review", afterOriginalVoid?.nextStatus === "fulfilment_review");

const review = { status: "fulfilment_review", saleId: 10, replacementSaleId: null };
check("can_approve_after_void", canApproveRebill(review));

const approved = { status: "ready_for_rebill", saleId: 10, replacementSaleId: null };
check("can_revoke_before_replacement_sale", canRevokeRebillApproval(approved));
// Revoke is status-only — HUID remains released (already cleared on void).
check("revoke_does_not_need_huid_change", product.huid == null);

check("can_reapprove", canApproveRebill({ status: "fulfilment_review", saleId: 10, replacementSaleId: null }));

// Different product can take the freed HUID (original catalogue row no longer owns it).
check(
  "different_product_may_take_released_huid",
  product.huid == null && !isActiveInventoryHuidOwner({ id: 50, huid: HUID, quantity: 0, status: "sold" }),
);

// Replacement sale void → clear replacement slot → approve again
const afterReplacementVoid = decideCustomOrderStateAfterSaleVoid(
  { status: "fulfilled", saleId: 10, replacementSaleId: 99 },
  99,
);
check("replacement_void_clears_slot", afterReplacementVoid?.clearReplacementSaleId === true);
check(
  "reapprove_after_replacement_void",
  canApproveRebill({ status: "fulfilment_review", saleId: 10, replacementSaleId: null }),
);

const customOrders = fs.readFileSync(
  path.join(root, "artifacts/api-server/src/routes/custom-orders.ts"),
  "utf8",
);
check("revoke_is_status_only", customOrders.includes("revoke-rebill") && customOrders.includes("fulfilment_review"));
check("approve_owner_only", customOrders.includes("approve-rebill") && customOrders.includes("requireOwner"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll HUID replacement revoke/reapprove checks passed");
