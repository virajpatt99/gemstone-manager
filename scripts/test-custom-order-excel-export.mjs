/**
 * Offline tests for Custom Orders Excel export helpers + route/UI contracts.
 * No DB / no production writes.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CUSTOM_ORDER_EXPORT_COLUMNS,
  CUSTOM_ORDER_EXPORT_PERIODS,
  DEFAULT_CUSTOM_ORDER_EXPORT_PERIOD,
  buildCustomOrderExportRows,
  cellValue,
  customOrderExportFilename,
  customOrderExportSheetMatrix,
  exportPeriodShowsInput,
  formatOrderDate,
  invoiceNumberFromSaleId,
  isValidYmd,
  mapCustomOrderToExportRow,
  parseCustomOrderExportPeriod,
} from "../artifacts/api-server/src/lib/customOrderExcelExport.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check("default_period_is_all", DEFAULT_CUSTOM_ORDER_EXPORT_PERIOD === "all");
check(
  "five_period_options",
  CUSTOM_ORDER_EXPORT_PERIODS.length === 5
    && CUSTOM_ORDER_EXPORT_PERIODS.includes("all")
    && CUSTOM_ORDER_EXPORT_PERIODS.includes("day")
    && CUSTOM_ORDER_EXPORT_PERIODS.includes("range")
    && CUSTOM_ORDER_EXPORT_PERIODS.includes("month")
    && CUSTOM_ORDER_EXPORT_PERIODS.includes("year"),
);

check("period_all_no_inputs", !exportPeriodShowsInput("all", "day") && !exportPeriodShowsInput("all", "from") && !exportPeriodShowsInput("all", "year"));
check("period_day_only_day", exportPeriodShowsInput("day", "day") && !exportPeriodShowsInput("day", "from") && !exportPeriodShowsInput("day", "month"));
check("period_range_from_to", exportPeriodShowsInput("range", "from") && exportPeriodShowsInput("range", "to") && !exportPeriodShowsInput("range", "day"));
check("period_month_month_year", exportPeriodShowsInput("month", "month") && exportPeriodShowsInput("month", "year") && !exportPeriodShowsInput("month", "day"));
check("period_year_only_year", exportPeriodShowsInput("year", "year") && !exportPeriodShowsInput("year", "month") && !exportPeriodShowsInput("year", "from"));

check(
  "columns_include_required",
  CUSTOM_ORDER_EXPORT_COLUMNS.includes("Order ID")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Customer Name")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Customer Phone")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Order Name / Description")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Metal Type")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Purity")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Gross Weight")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Net Weight")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Making Charge Type")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Making Charge Value")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Agreed Price")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Status")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Linked Sale ID")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Invoice Number")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Order Date")
    && CUSTOM_ORDER_EXPORT_COLUMNS.includes("Last Updated"),
);

check("missing_values_blank", cellValue(null) === "" && cellValue(undefined) === "" && cellValue("  ") === "");
check("order_date_prefers_requested", formatOrderDate("2026-10-18", "2026-10-19T12:00:00.000Z") === "2026-10-18");
check("invoice_from_sale_id", invoiceNumberFromSaleId(42) === "42" && invoiceNumberFromSaleId(null) === "");

const statuses = ["requested", "in_progress", "ready", "fulfilled", "cancelled", "fulfilment_review", "ready_for_rebill"];
const statusRows = buildCustomOrderExportRows(
  statuses.map((status, i) => ({
    id: i + 1,
    description: `Order ${status}`,
    status,
    customerName: "Test",
    customerMobile: "+91 9900000000",
    metalType: "gold",
    purity: "22K",
    grossWeight: "10",
    netWeight: "9.5",
    makingChargeType: "fixed",
    makingChargeValue: "500",
    agreedPrice: "1000",
    requestedDate: "2026-01-01",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    saleId: status === "fulfilled" ? 99 : null,
  })),
);
check("all_statuses_exported", statusRows.length === statuses.length && statuses.every((s) => statusRows.some((r) => r.Status === s)));
check(
  "fulfilled_links_sale_and_invoice",
  statusRows.find((r) => r.Status === "fulfilled")?.["Linked Sale ID"] === "99"
    && statusRows.find((r) => r.Status === "fulfilled")?.["Invoice Number"] === "99",
);

const accurate = mapCustomOrderToExportRow({
  id: 7,
  description: "Fensi Soniyo",
  metalType: "gold",
  purity: "20K",
  grossWeight: "21.00",
  netWeight: "20.13",
  makingChargeType: "percentage",
  makingChargeValue: "15",
  agreedPrice: null,
  status: "requested",
  requestedDate: "2026-10-18",
  createdAt: "2026-10-18T22:51:54.684Z",
  updatedAt: "2026-10-18T22:59:21.847Z",
  saleId: null,
  customerName: "Meru Ram Pampaniya",
  customerMobile: "+91 9909741750",
});
check(
  "accurate_exported_values",
  accurate["Order ID"] === 7
    && accurate["Order Name / Description"] === "Fensi Soniyo"
    && accurate["Net Weight"] === "20.13"
    && accurate["Agreed Price"] === ""
    && accurate.Status === "requested",
);

const emptyMatrix = customOrderExportSheetMatrix([]);
check(
  "empty_results_keep_headers",
  emptyMatrix.length === 1
    && emptyMatrix[0].length === CUSTOM_ORDER_EXPORT_COLUMNS.length
    && emptyMatrix[0][0] === "Order ID",
);

check("ymd_valid", isValidYmd("2026-10-18") && !isValidYmd("2026-13-01") && !isValidYmd("2026-02-30") && !isValidYmd("18-10-2026"));

const allParsed = parseCustomOrderExportPeriod({});
check("parse_default_all", allParsed.ok && allParsed.period === "all" && allParsed.range === null);

const dayParsed = parseCustomOrderExportPeriod({ period: "day", date: "2026-10-18" });
check(
  "parse_specific_day",
  dayParsed.ok
    && dayParsed.period === "day"
    && dayParsed.range?.start === "2026-10-18"
    && dayParsed.range?.endExclusive === "2026-10-19",
);

const rangeParsed = parseCustomOrderExportPeriod({ period: "range", from: "2026-10-01", to: "2026-10-18" });
check(
  "parse_inclusive_range",
  rangeParsed.ok
    && rangeParsed.range?.start === "2026-10-01"
    && rangeParsed.range?.endExclusive === "2026-10-19",
);

const sameDayRange = parseCustomOrderExportPeriod({ period: "range", from: "2026-10-18", to: "2026-10-18" });
check(
  "parse_same_day_range_inclusive",
  sameDayRange.ok
    && sameDayRange.range?.start === "2026-10-18"
    && sameDayRange.range?.endExclusive === "2026-10-19",
);

const monthParsed = parseCustomOrderExportPeriod({ period: "month", year: "2026", month: "10" });
check(
  "parse_monthly",
  monthParsed.ok
    && monthParsed.range?.start === "2026-10-01"
    && monthParsed.range?.endExclusive === "2026-11-01"
    && monthParsed.fileLabel === "2026-10",
);

const yearParsed = parseCustomOrderExportPeriod({ period: "year", year: "2026" });
check(
  "parse_yearly",
  yearParsed.ok
    && yearParsed.range?.start === "2026-01-01"
    && yearParsed.range?.endExclusive === "2027-01-01"
    && yearParsed.fileLabel === "2026",
);

check("reject_invalid_day", !parseCustomOrderExportPeriod({ period: "day", date: "not-a-date" }).ok);
check("reject_reversed_range", !parseCustomOrderExportPeriod({ period: "range", from: "2026-10-20", to: "2026-10-01" }).ok);
check("reject_invalid_month", !parseCustomOrderExportPeriod({ period: "month", year: "2026", month: "13" }).ok);
check("reject_invalid_year", !parseCustomOrderExportPeriod({ period: "year", year: "abcd" }).ok);
check("reject_unknown_period", !parseCustomOrderExportPeriod({ period: "weekly" }).ok);

check("filename_period_label", customOrderExportFilename("2026-10") === "Custom_Orders_2026-10.xlsx");
check("filename_all_uses_today", /^Custom_Orders_\d{4}-\d{2}-\d{2}\.xlsx$/.test(customOrderExportFilename("all", new Date("2026-10-20T10:00:00Z"))));

const route = readFileSync(path.join(root, "artifacts/api-server/src/routes/custom-orders.ts"), "utf8");
const exportIdx = route.indexOf('router.get("/custom-orders/export"');
const idIdx = route.indexOf('router.get("/custom-orders/:id"');
check("route_export_before_id_param", exportIdx > 0 && idIdx > exportIdx);
check("route_export_require_staff", /router\.get\(\s*"\/custom-orders\/export"\s*,\s*requireStaff/.test(route));
check("route_uses_parse_period", route.includes("parseCustomOrderExportPeriod"));
check("route_filters_created_at_kolkata", route.includes("Asia/Kolkata") && route.includes("created_at"));
check("route_export_independent_of_sales", !route.includes("/reports/export"));

const indexPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/index.tsx"), "utf8");
check("ui_default_period_all", indexPage.includes('useState<ExportPeriod>("all")'));
check("ui_five_options", indexPage.includes('value="all"') && indexPage.includes('value="day"') && indexPage.includes('value="range"') && indexPage.includes('value="month"') && indexPage.includes('value="year"'));
check("ui_conditional_day", indexPage.includes('exportPeriod === "day"') && indexPage.includes('data-testid="custom-orders-export-day"'));
check("ui_conditional_range", indexPage.includes('exportPeriod === "range"') && indexPage.includes('data-testid="custom-orders-export-range"'));
check("ui_conditional_month", indexPage.includes('exportPeriod === "month"') && indexPage.includes('data-testid="custom-orders-export-month"'));
check("ui_conditional_year", indexPage.includes('exportPeriod === "year"') && indexPage.includes('data-testid="custom-orders-export-year"'));
check("ui_export_button_loading", indexPage.includes('data-testid="custom-orders-export-excel"') && indexPage.includes("preparing"));
check("ui_passes_period_query", indexPage.includes("params.set(\"period\"") && indexPage.includes("/api/custom-orders/export?"));
check(
  "ui_compact_toolbar",
  indexPage.includes("flex flex-row items-center gap-2")
    && indexPage.includes("sm:h-9")
    && indexPage.includes("h-11")
    && indexPage.includes("text-base sm:text-xs")
    && indexPage.includes("sm:hidden\">Export")
    && indexPage.includes("hidden sm:inline")
    && !indexPage.includes("rounded-2xl p-4 flex flex-col gap-3"),
);

const reports = readFileSync(path.join(root, "artifacts/api-server/src/routes/reports.ts"), "utf8");
check("sales_export_untouched", reports.includes('router.get("/reports/export"') && !reports.includes("custom-orders/export"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log(`\nAll custom-order Excel export checks passed`);
