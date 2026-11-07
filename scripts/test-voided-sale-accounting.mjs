/**
 * Voided-sale accounting: receivables / valid sales exclude voided; history preserved.
 * Run: node scripts/test-voided-sale-accounting.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isActiveValidSale,
  isCollectibleReceivableSale,
  isSaleVoidedAccounting,
  remainingAmountValue,
  sumActiveValidSaleTotals,
  sumCollectibleRemaining,
  COLLECTIBLE_RECEIVABLE_SQL,
  ACTIVE_VALID_SALE_SQL,
} from "../artifacts/api-server/src/lib/saleAccountingRules.ts";
import {
  collectibleRemainingAmount,
  shouldShowSaleDueAmount,
  sumCollectibleRemainingAmounts,
} from "../artifacts/jewelry-shop/src/lib/saleStatusDisplay.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const voidedUnpaid = {
  id: 1,
  customerId: 10,
  status: "voided",
  remainingAmount: 238007.25,
  totalAmount: 250000,
  advancePaid: 11992.75,
  voidedAt: "2026-10-28T21:11:42.168Z",
};
const voidedPartialFlag = {
  id: 2,
  customerId: 10,
  status: "partial",
  remaining_amount: 5000,
  totalAmount: 20000,
  advancePaid: 15000,
  voided_at: "2026-11-01T10:00:00.000Z",
};
const pendingA = {
  id: 3,
  customerId: 10,
  status: "pending",
  remainingAmount: 10000,
  totalAmount: 10000,
  advancePaid: 0,
};
const partialB = {
  id: 4,
  customerId: 10,
  status: "partial",
  remainingAmount: 2500.5,
  totalAmount: 8000,
  advancePaid: 5499.5,
};
const completedC = {
  id: 5,
  customerId: 10,
  status: "completed",
  remainingAmount: 0,
  totalAmount: 12000,
  advancePaid: 12000,
};
const otherCustomerPending = {
  id: 6,
  customerId: 99,
  status: "pending",
  remainingAmount: 7777,
  totalAmount: 7777,
  advancePaid: 0,
};
const voidedOther = {
  id: 7,
  customerId: 99,
  status: "voided",
  remainingAmount: 99999,
  totalAmount: 99999,
  advancePaid: 0,
  voidedAt: "2026-11-02T00:00:00.000Z",
};

check("voided_status_is_voided", isSaleVoidedAccounting(voidedUnpaid));
check("voided_at_flag_is_voided", isSaleVoidedAccounting(voidedPartialFlag));
check("pending_not_voided", !isSaleVoidedAccounting(pendingA));

check("voided_not_collectible", !isCollectibleReceivableSale(voidedUnpaid));
check("voided_flag_not_collectible", !isCollectibleReceivableSale(voidedPartialFlag));
check("pending_collectible", isCollectibleReceivableSale(pendingA));
check("partial_collectible", isCollectibleReceivableSale(partialB));
check("completed_not_collectible", !isCollectibleReceivableSale(completedC));
const zeroRemainingPending = {
  id: 8,
  customerId: 10,
  status: "pending",
  remainingAmount: 0,
  totalAmount: 5000,
  advancePaid: 5000,
};
const zeroRemainingPartial = {
  id: 9,
  customerId: 10,
  status: "partial",
  remaining_amount: "0.00",
  totalAmount: 8000,
  advancePaid: 8000,
};
check("zero_remaining_pending_not_collectible", !isCollectibleReceivableSale(zeroRemainingPending));
check("zero_remaining_partial_not_collectible", !isCollectibleReceivableSale(zeroRemainingPartial));
check(
  "zero_remaining_excluded_from_sum",
  sumCollectibleRemaining([pendingA, zeroRemainingPending, zeroRemainingPartial, partialB]) === 12500.5,
);

check(
  "voided_preserves_remaining_field",
  remainingAmountValue(voidedUnpaid) === 238007.25,
);
check(
  "voided_preserves_advance",
  Number(voidedUnpaid.advancePaid) === 11992.75,
);
check(
  "voided_preserves_invoice_total",
  Number(voidedUnpaid.totalAmount) === 250000,
);

const customer10 = [voidedUnpaid, voidedPartialFlag, pendingA, partialB, completedC];
const allSales = [...customer10, otherCustomerPending, voidedOther];

check(
  "customer_outstanding_excludes_voided",
  sumCollectibleRemaining(customer10) === 12500.5,
);
check(
  "dashboard_receivable_excludes_all_voided",
  sumCollectibleRemaining(allSales) === 12500.5 + 7777,
);
check(
  "multiple_voided_do_not_distort",
  sumCollectibleRemaining([voidedUnpaid, voidedPartialFlag, voidedOther]) === 0,
);
check(
  "unrelated_customer_untouched",
  sumCollectibleRemaining(allSales.filter((s) => s.customerId === 99)) === 7777,
);
check(
  "active_unpaid_and_partial_still_count",
  sumCollectibleRemaining([pendingA, partialB]) === 12500.5,
);
check("voided_not_active_valid_sale", !isActiveValidSale(voidedUnpaid));
check("completed_is_active_valid_sale", isActiveValidSale(completedC));
check(
  "valid_sales_total_excludes_voided",
  sumActiveValidSaleTotals(customer10) === 10000 + 8000 + 12000,
);
check(
  "dashboard_sales_total_excludes_voided",
  sumActiveValidSaleTotals(allSales) === 10000 + 8000 + 12000 + 7777,
);

check(
  "ui_helper_matches_backend_sum",
  sumCollectibleRemainingAmounts(customer10) === sumCollectibleRemaining(customer10),
);
check("ui_voided_due_zero", collectibleRemainingAmount(voidedUnpaid) === 0);
check("ui_voided_no_due_flag", !shouldShowSaleDueAmount(voidedUnpaid));

const dashboard = readFileSync(path.join(root, "artifacts/api-server/src/routes/dashboard.ts"), "utf8");
const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const reportStats = readFileSync(path.join(root, "artifacts/api-server/src/lib/reportStats.ts"), "utf8");
const saleAccounting = readFileSync(path.join(root, "artifacts/api-server/src/lib/saleAccounting.ts"), "utf8");
const billsRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/bills.ts"), "utf8");

check(
  "shared_accounting_module_exists",
  saleAccounting.includes("collectibleReceivableWhere") &&
    saleAccounting.includes("activeValidSaleWhere") &&
    saleAccounting.includes("isNull(salesTable.voidedAt)") &&
    saleAccounting.includes("gt(salesTable.remainingAmount, \"0\")") &&
    saleAccounting.includes("saleAccountingRules"),
);
check(
  "dashboard_uses_collectible_filter",
  dashboard.includes("collectibleReceivableWhere") &&
    dashboard.includes("activeValidSaleWhere") &&
    !dashboard.includes('eq(salesTable.status, "pending")'),
);
check(
  "pending_payments_uses_collectible_where",
  dashboard.includes("/dashboard/pending-payments") &&
    dashboard.includes("collectibleReceivableWhere()"),
);
check(
  "worker_stats_exclude_voided",
  salesRoute.includes("/sales/stats/by-worker") &&
    salesRoute.includes("AND s.voided_at IS NULL") &&
    salesRoute.includes("s.status IN ('pending', 'partial', 'completed')"),
);
check(
  "report_stats_exclude_voided_at",
  (reportStats.match(/s\.voided_at IS NULL/g) || []).length >= 3,
);
check(
  "sql_fragments_document_dual_guard",
  ACTIVE_VALID_SALE_SQL.includes("voided_at IS NULL") &&
    COLLECTIBLE_RECEIVABLE_SQL.includes("voided_at IS NULL") &&
    COLLECTIBLE_RECEIVABLE_SQL.includes("'pending', 'partial'") &&
    COLLECTIBLE_RECEIVABLE_SQL.includes("CAST(s.remaining_amount AS DECIMAL) > 0"),
);
check(
  "bills_keep_voided_accessible",
  billsRoute.includes("linkedSaleVoided") &&
    billsRoute.includes("linkedSaleStatus") &&
    !billsRoute.includes("status !== 'voided'") &&
    !billsRoute.includes('status != "voided"'),
);

const dashboardUi = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/dashboard.tsx"), "utf8");
const myPurchases = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/my-purchases.tsx"), "utf8");
const salesIndex = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/index.tsx"), "utf8");

check(
  "dashboard_ui_uses_shared_status_helpers",
  dashboardUi.includes("saleStatusLabelKey") &&
    dashboardUi.includes("saleStatusStyleKey") &&
    dashboardUi.includes('voided: "text-red-400"') &&
    !dashboardUi.includes("saleStatusKey"),
);
check(
  "my_purchases_excludes_voided_from_balance",
  myPurchases.includes("sumCollectibleRemainingAmounts") &&
    myPurchases.includes("shouldShowSaleDueAmount") &&
    myPurchases.includes('t("voided")'),
);
check(
  "sales_list_gates_due",
  salesIndex.includes("shouldShowSaleDueAmount(sale)"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll voided-sale accounting checks passed");
