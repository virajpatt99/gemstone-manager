/**
 * List/detail custom-order status presentation must stay aligned.
 * Run: node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-custom-order-status-display.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  customOrderStatusKey,
  customOrderVoidAnnotation,
} from "../artifacts/jewelry-shop/src/lib/customOrderStatusDisplay.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

check("status_key_fulfilled", customOrderStatusKey("fulfilled") === "fulfilled");
check(
  "void_annotation_when_fulfilled_and_sale_voided",
  customOrderVoidAnnotation({ status: "fulfilled", fulfilmentSaleVoided: true }) === "Linked sale voided",
);
check(
  "no_void_annotation_for_clean_fulfilled",
  customOrderVoidAnnotation({ status: "fulfilled", fulfilmentSaleVoided: false }) == null,
);
check(
  "fulfilment_review_has_no_extra_annotation",
  customOrderVoidAnnotation({ status: "fulfilment_review", fulfilmentSaleVoided: true }) == null,
);

const indexSrc = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/index.tsx"), "utf8");
check(
  "list_uses_shared_status_helpers",
  indexSrc.includes("customOrderStatusKey") && indexSrc.includes("customOrderVoidAnnotation"),
);
check(
  "list_does_not_replace_fulfilled_with_hardcoded_void",
  !indexSrc.includes('o.status === "fulfilment_review" || o.fulfilmentSaleVoided')
    && !indexSrc.includes('"Sale Voided · Awaiting Owner Approval"'),
);

const detailSrc = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/detail.tsx"), "utf8");
check(
  "detail_chip_uses_order_status",
  detailSrc.includes("STATUS_KEYS[order.status]") || detailSrc.includes("STATUS_KEYS[order.status]"),
);
check(
  "detail_keeps_void_banner",
  detailSrc.includes("fulfilmentSaleVoided") && detailSrc.includes("customOrderVoidedFulfilmentHint"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll custom-order status display checks passed");
