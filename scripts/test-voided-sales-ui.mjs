/**
 * Focused regression: voided sales must never present as Pending / collectible Due.
 * UI presentation only — does not touch API/financial engine.
 * Run: node scripts/test-voided-sales-ui.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  collectibleRemainingAmount,
  isSaleLinkedBillVoided,
  isSaleVoided,
  saleStatusLabelKey,
  saleStatusStyleKey,
  shouldShowSaleDueAmount,
  sumCollectibleRemainingAmounts,
} from "../artifacts/jewelry-shop/src/lib/saleStatusDisplay.ts";
import {
  compareProductsNewestFirst,
  sortProductsNewestFirst,
} from "../artifacts/jewelry-shop/src/lib/productNewestFirst.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const voidedUnpaid = { status: "voided", remainingAmount: 238007.25, voidedAt: "2026-10-28T21:11:42.168Z" };
const voidedByFlag = { status: "pending", remainingAmount: 100, voided_at: "2026-10-28T21:11:42.168Z" };
const pending = { status: "pending", remainingAmount: 434523.24 };
const partial = { status: "partial", remainingAmount: 5000 };
const completed = { status: "completed", remainingAmount: 0 };

check("voided_is_voided", isSaleVoided(voidedUnpaid));
check("voided_at_flag_is_voided", isSaleVoided(voidedByFlag));
check("pending_not_voided", !isSaleVoided(pending));

check("voided_label_never_pending", saleStatusLabelKey(voidedUnpaid) === "voided");
check("voided_style_voided", saleStatusStyleKey(voidedUnpaid) === "voided");
check("voided_no_due_despite_remaining", !shouldShowSaleDueAmount(voidedUnpaid));
check("voided_flag_no_due", !shouldShowSaleDueAmount(voidedByFlag));

check("pending_label", saleStatusLabelKey(pending) === "pending");
check("pending_shows_due", shouldShowSaleDueAmount(pending));
check("partial_label", saleStatusLabelKey(partial) === "partial");
check("partial_shows_due", shouldShowSaleDueAmount(partial));
check("completed_label_paid", saleStatusLabelKey(completed) === "paid");
check("completed_no_due", !shouldShowSaleDueAmount(completed));

const salesIndex = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/index.tsx"), "utf8");
const customerDetail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/customers/detail.tsx"), "utf8");
const saleDetail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/detail.tsx"), "utf8");

check(
  "sales_index_uses_shared_helper",
  salesIndex.includes("saleStatusLabelKey") &&
    salesIndex.includes("saleStatusStyleKey") &&
    salesIndex.includes("shouldShowSaleDueAmount") &&
    salesIndex.includes('voided: { bg: "bg-red-500/20"'),
);
check(
  "sales_index_no_fallback_pending_ternary",
  !salesIndex.includes('sale.status === "completed" ? t("paid") : sale.status === "partial" ? t("partial") : t("pending")'),
);
check(
  "sales_index_due_gated",
  salesIndex.includes("shouldShowSaleDueAmount(sale)") && !salesIndex.includes("sale.remainingAmount > 0 &&"),
);

check(
  "customer_detail_uses_shared_helper",
  customerDetail.includes("saleStatusLabelKey") &&
    customerDetail.includes("saleStatusStyleKey") &&
    customerDetail.includes('voided: { bg: "bg-red-500/20"'),
);
check(
  "customer_detail_no_fallback_pending_ternary",
  !customerDetail.includes('sale.status === "completed" ? "paid" : sale.status === "partial" ? "partial" : "pending"'),
);

check(
  "sale_detail_voided_due_neutral",
  saleDetail.includes('isVoided ? "—"') &&
    saleDetail.includes("sale-detail-due-amount") &&
    saleDetail.includes("isSaleVoided") &&
    saleDetail.includes("text-muted-foreground"),
);
check(
  "sale_detail_keeps_void_modal",
  saleDetail.includes("button-void-sale") &&
    saleDetail.includes("button-confirm-void") &&
    saleDetail.includes("input-void-reason") &&
    saleDetail.includes("voidSaleConfirm"),
);
check(
  "sale_detail_blocks_payment_when_voided",
  saleDetail.includes("canEdit && !isVoided && Number(s.remainingAmount) > 0"),
);

check(
  "linked_bill_voided_flag",
  isSaleLinkedBillVoided({ linkedSaleVoided: true, linkedSaleStatus: "voided" }),
);
check(
  "linked_bill_voided_via_status",
  isSaleLinkedBillVoided({ linkedSaleVoided: false, linkedSaleStatus: "voided" }),
);
check(
  "linked_bill_active_not_voided",
  !isSaleLinkedBillVoided({ linkedSaleVoided: false, linkedSaleStatus: "pending" }),
);

check("collectible_remaining_voided_zero", collectibleRemainingAmount(voidedUnpaid) === 0);
check(
  "sum_collectible_excludes_voided",
  sumCollectibleRemainingAmounts([voidedUnpaid, pending, partial, completed]) === 434523.24 + 5000,
);

const dashboardPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/dashboard.tsx"), "utf8");
const myPurchasesPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/my-purchases.tsx"), "utf8");
check(
  "dashboard_recent_sales_use_shared_helpers",
  dashboardPage.includes("saleStatusLabelKey") &&
    dashboardPage.includes("saleStatusStyleKey") &&
    dashboardPage.includes('voided: "text-red-400"') &&
    !dashboardPage.includes("saleStatusKey("),
);
check(
  "my_purchases_uses_shared_helpers",
  myPurchasesPage.includes("saleStatusLabelKey") &&
    myPurchasesPage.includes("sumCollectibleRemainingAmounts") &&
    myPurchasesPage.includes('voided: { bg: "bg-red-500/20"'),
);

const billsIndex = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/bills/index.tsx"), "utf8");
const billsDetail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/bills/detail.tsx"), "utf8");
const billsRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/bills.ts"), "utf8");

check(
  "bills_api_enriches_linked_sale_status",
  billsRoute.includes("linkedSaleFieldsForBills") &&
    billsRoute.includes("linkedSaleVoided") &&
    billsRoute.includes("linkedSaleStatus") &&
    billsRoute.includes("salesTable"),
);
check(
  "bills_list_shows_voided_badge",
  billsIndex.includes("isSaleLinkedBillVoided") &&
    billsIndex.includes('t("voided")') &&
    billsIndex.includes("sales-bill-voided-") &&
    !billsIndex.includes('t("pending")'),
);
check(
  "bills_list_keeps_final_amount",
  billsIndex.includes("bill.finalAmount") && billsIndex.includes("toLocaleString(\"en-IN\")"),
);
check(
  "bills_list_no_collectible_due",
  !billsIndex.includes("remainingAmount") && !billsIndex.includes('t("due")'),
);
check(
  "bills_detail_voided_badge",
  billsDetail.includes("isSaleLinkedBillVoided") &&
    billsDetail.includes("bill-detail-voided-badge") &&
    billsDetail.includes('t("voided")'),
);

const older = { id: 10, createdAt: "2026-01-01T00:00:00.000Z" };
const newer = { id: 11, createdAt: "2026-10-28T00:00:00.000Z" };
const sameTimeHigherId = { id: 12, createdAt: "2026-10-28T00:00:00.000Z" };
check("product_compare_newer_first", compareProductsNewestFirst(newer, older) < 0);
check("product_compare_id_tiebreak", compareProductsNewestFirst(sameTimeHigherId, newer) < 0);
check(
  "product_sort_newest_first",
  sortProductsNewestFirst([older, sameTimeHigherId, newer]).map((p) => p.id).join(",") === "12,11,10",
);

const barcodesPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/barcodes.tsx"), "utf8");
const productsRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/products.ts"), "utf8");
check(
  "products_api_newest_first",
  productsRoute.includes("orderBy(desc(productsTable.createdAt), desc(productsTable.id))"),
);
check(
  "barcodes_uses_newest_first_sort",
  barcodesPage.includes("sortProductsNewestFirst") &&
    barcodesPage.includes('from "@/lib/productNewestFirst"'),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll voided-sales UI checks passed");
