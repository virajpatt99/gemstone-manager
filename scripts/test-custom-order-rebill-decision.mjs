/**
 * Unit tests for reversible rebill approval helpers.
 * Run: node --experimental-strip-types scripts/test-custom-order-rebill-decision.mjs
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const rulesPath = pathToFileURL(
  path.join(root, "artifacts", "api-server", "src", "lib", "customOrderRules.ts"),
).href;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const script = `
  import {
    canApproveRebill,
    canRevokeRebillApproval,
    canRejectRebill,
    canFulfilCustomOrder,
    customOrderRebillDisplayStatus,
    decideCustomOrderStateAfterSaleVoid,
  } from ${JSON.stringify(rulesPath)};

  const review = { status: "fulfilment_review", replacementSaleId: null, saleId: 10 };
  const approved = { status: "ready_for_rebill", replacementSaleId: null, saleId: 10 };
  const replaced = { status: "fulfilled", replacementSaleId: 99, saleId: 10 };

  if (!canApproveRebill(review)) process.exit(2);
  if (canApproveRebill(approved)) process.exit(3);
  if (!canRevokeRebillApproval(approved)) process.exit(4);
  if (canRevokeRebillApproval(replaced)) process.exit(5);
  if (!canRejectRebill(review)) process.exit(6);
  if (canFulfilCustomOrder(review)) process.exit(7);
  if (!canFulfilCustomOrder(approved)) process.exit(8);
  if (customOrderRebillDisplayStatus(review) !== "sale_voided_awaiting_approval") process.exit(9);
  if (customOrderRebillDisplayStatus(approved) !== "ready_for_rebill") process.exit(10);

  const recovery = decideCustomOrderStateAfterSaleVoid(replaced, 99);
  if (!recovery?.clearReplacementSaleId || recovery.preservedOriginalSaleId !== 10) process.exit(11);

  console.log("REBILL_DECISION_OK");
`;

const r = spawnSync(process.execPath, ["--experimental-strip-types", "-e", script], {
  encoding: "utf8",
  cwd: root,
});
check("rebill_decision_helpers", r.status === 0 && String(r.stdout).includes("REBILL_DECISION_OK"), (r.stderr || r.stdout || "").slice(0, 400));
if (!process.exitCode) console.log("\nALL_REBILL_DECISION_CHECKS_PASS");
