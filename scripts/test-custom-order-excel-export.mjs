/**
 * Offline tests for Custom Orders Excel export helpers + route/UI contracts.
 * No DB / no production writes.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CUSTOM_ORDER_EXPORT_COLUMNS,
  buildCustomOrderExportRows,
  cellValue,
  customOrderExportFilename,
  customOrderExportSheetMatrix,
  formatOrderDate,
  invoiceNumberFromSaleId,
  mapCustomOrderToExportRow,
} from "../artifacts/api-server/src/lib/customOrderExcelExport.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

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
check("order_date_falls_back_created", formatOrderDate(null, "2026-10-19T12:00:00.000Z") === "2026-10-19");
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
check(
  "cancelled_no_sale_link",
  statusRows.find((r) => r.Status === "cancelled")?.["Linked Sale ID"] === ""
    && statusRows.find((r) => r.Status === "cancelled")?.["Invoice Number"] === "",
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
    && accurate["Customer Name"] === "Meru Ram Pampaniya"
    && accurate["Customer Phone"] === "+91 9909741750"
    && accurate["Net Weight"] === "20.13"
    && accurate["Gross Weight"] === "21.00"
    && accurate["Making Charge Type"] === "percentage"
    && accurate["Making Charge Value"] === "15"
    && accurate["Agreed Price"] === ""
    && accurate.Status === "requested"
    && accurate["Order Date"] === "2026-10-18",
);

const emptyMatrix = customOrderExportSheetMatrix([]);
check(
  "empty_results_keep_headers",
  emptyMatrix.length === 1
    && emptyMatrix[0].length === CUSTOM_ORDER_EXPORT_COLUMNS.length
    && emptyMatrix[0][0] === "Order ID",
);

const filledMatrix = customOrderExportSheetMatrix([{ id: 1, description: "A", status: "ready" }]);
check("filled_matrix_has_header_and_row", filledMatrix.length === 2 && filledMatrix[1][0] === 1);

check("filename_pattern", /^Custom_Orders_\d{4}-\d{2}-\d{2}\.xlsx$/.test(customOrderExportFilename(new Date("2026-10-20T10:00:00Z"))));

const route = readFileSync(path.join(root, "artifacts/api-server/src/routes/custom-orders.ts"), "utf8");
const exportIdx = route.indexOf('router.get("/custom-orders/export"');
const idIdx = route.indexOf('router.get("/custom-orders/:id"');
check("route_export_before_id_param", exportIdx > 0 && idIdx > exportIdx);
check("route_export_require_staff", /router\.get\(\s*"\/custom-orders\/export"\s*,\s*requireStaff/.test(route));
check("route_export_independent_of_sales", route.includes("customOrderExportSheetMatrix") && !route.includes("/reports/export"));

const indexPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/index.tsx"), "utf8");
check("ui_export_button", indexPage.includes('data-testid="custom-orders-export-excel"') && indexPage.includes("/api/custom-orders/export"));
check("ui_keeps_owner_new", indexPage.includes("customOrderNew") && indexPage.includes("isOwner"));

const reports = readFileSync(path.join(root, "artifacts/api-server/src/routes/reports.ts"), "utf8");
check("sales_export_untouched", reports.includes('router.get("/reports/export"') && !reports.includes("custom-orders/export"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll custom-order Excel export checks passed");
