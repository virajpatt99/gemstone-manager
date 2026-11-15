/**
 * Replacement-sale void must reopen fulfilment_review and clear replacement_sale_id
 * so the owner can approve and create a subsequent replacement. Original sale_id stays.
 *
 * Run: node --experimental-strip-types scripts/test-custom-order-replacement-void-lifecycle.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const rulesPath = pathToFileURL(
  path.join(root, "artifacts", "api-server", "src", "lib", "customOrderRules.ts"),
).href;

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const script = `
  import {
    decideCustomOrderStateAfterSaleVoid,
    canApproveRebill,
    canRejectRebill,
    canRevokeRebillApproval,
    canFulfilCustomOrder,
    isRebillFulfilment,
  } from ${JSON.stringify(rulesPath)};

  // Lifecycle: original fulfilled → void original → review → approve → replace → void replacement → review again
  const afterOriginalVoid = decideCustomOrderStateAfterSaleVoid(
    { status: "fulfilled", saleId: 10, replacementSaleId: null },
    10,
  );
  if (!afterOriginalVoid?.applies) process.exit(2);
  if (afterOriginalVoid.clearReplacementSaleId) process.exit(3);
  if (afterOriginalVoid.preservedOriginalSaleId !== 10) process.exit(4);

  const review = { status: "fulfilment_review", saleId: 10, replacementSaleId: null };
  if (!canApproveRebill(review) || !canRejectRebill(review)) process.exit(5);
  if (canFulfilCustomOrder(review)) process.exit(6);

  const approved = { status: "ready_for_rebill", saleId: 10, replacementSaleId: null };
  if (!canRevokeRebillApproval(approved) || !isRebillFulfilment(approved)) process.exit(7);

  const replaced = { status: "fulfilled", saleId: 10, replacementSaleId: 99 };
  if (canApproveRebill(replaced)) process.exit(8);
  if (canFulfilCustomOrder(replaced)) process.exit(9);

  const afterReplacementVoid = decideCustomOrderStateAfterSaleVoid(replaced, 99);
  if (!afterReplacementVoid?.applies) process.exit(10);
  if (!afterReplacementVoid.clearReplacementSaleId) process.exit(11);
  if (afterReplacementVoid.preservedOriginalSaleId !== 10) process.exit(12);
  if (afterReplacementVoid.voidedReplacementSaleId !== 99) process.exit(13);

  // After clear → owner can approve again and create a new replacement
  const reopened = { status: "fulfilment_review", saleId: 10, replacementSaleId: null };
  if (!canApproveRebill(reopened)) process.exit(14);
  const readyAgain = { status: "ready_for_rebill", saleId: 10, replacementSaleId: null };
  if (!isRebillFulfilment(readyAgain)) process.exit(15);

  // Unrelated sale void does not apply
  const noop = decideCustomOrderStateAfterSaleVoid(replaced, 55);
  if (noop != null) process.exit(16);

  console.log("REPLACEMENT_VOID_LIFECYCLE_OK");
`;

const r = spawnSync(process.execPath, ["--experimental-strip-types", "-e", script], {
  encoding: "utf8",
  cwd: root,
});
check(
  "replacement_void_lifecycle_helpers",
  r.status === 0 && String(r.stdout).includes("REPLACEMENT_VOID_LIFECYCLE_OK"),
  (r.stderr || r.stdout || "").slice(0, 500),
);

const salesRoute = fs.readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const ordersRoute = fs.readFileSync(path.join(root, "artifacts/api-server/src/routes/custom-orders.ts"), "utf8");
const detailUi = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/detail.tsx"), "utf8");

check("void_uses_decide_helper", salesRoute.includes("decideCustomOrderStateAfterSaleVoid"));
check("void_clears_replacement_sale_id", salesRoute.includes("replacement_sale_id = NULL"));
check("void_preserves_original_sale_id_audit", salesRoute.includes("preservedOriginalSaleId"));
check("void_locks_custom_orders", /FOR UPDATE/.test(salesRoute) && salesRoute.includes("custom_orders"));
check("approve_requires_owner", ordersRoute.includes('approve-rebill", requireOwner'));
check("approve_not_management", !ordersRoute.includes('approve-rebill", requireManagement'));
check("approve_ui_owner_only", detailUi.includes('fulfilment_review" && isOwner') && detailUi.includes("custom-order-approve-rebill"));
check("approve_ui_requires_clear_slot", detailUi.includes("replacementSaleId == null") && detailUi.includes("custom-order-approve-rebill"));

if (!process.exitCode) console.log("\nALL_REPLACEMENT_VOID_LIFECYCLE_CHECKS_PASS");
