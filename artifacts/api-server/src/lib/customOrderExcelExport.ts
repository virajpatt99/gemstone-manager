/**
 * Pure helpers for Custom Orders Excel export (independent of Sales/Bills exports).
 */

export const CUSTOM_ORDER_EXPORT_COLUMNS = [
  "Order ID",
  "Order Date",
  "Last Updated",
  "Customer Name",
  "Customer Phone",
  "Order Name / Description",
  "Metal Type",
  "Purity",
  "Gross Weight",
  "Net Weight",
  "Making Charge Type",
  "Making Charge Value",
  "Agreed Price",
  "Status",
  "Linked Sale ID",
  "Invoice Number",
] as const;

export type CustomOrderExportColumn = (typeof CUSTOM_ORDER_EXPORT_COLUMNS)[number];

export type CustomOrderExportSource = {
  id: number;
  description?: string | null;
  category?: string | null;
  metalType?: string | null;
  purity?: string | null;
  grossWeight?: string | number | null;
  netWeight?: string | number | null;
  makingChargeType?: string | null;
  makingChargeValue?: string | number | null;
  agreedPrice?: string | number | null;
  status?: string | null;
  requestedDate?: string | Date | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
  saleId?: number | null;
  customerName?: string | null;
  customerMobile?: string | null;
};

export type CustomOrderExportRow = Record<CustomOrderExportColumn, string | number>;

/** Empty / missing cells are blank strings (clear in Excel; no invented values). */
export function cellValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  const s = String(value).trim();
  return s === "null" || s === "undefined" ? "" : s;
}

/** Prefer calendar order date; fall back to created timestamp (date-only when possible). */
export function formatOrderDate(requestedDate: unknown, createdAt: unknown): string {
  const requested = cellValue(requestedDate);
  if (requested) return requested.length >= 10 ? requested.slice(0, 10) : requested;
  const created = cellValue(createdAt);
  if (!created) return "";
  return created.length >= 10 ? created.slice(0, 10) : created;
}

export function formatUpdatedAt(updatedAt: unknown): string {
  const raw = cellValue(updatedAt);
  if (!raw) return "";
  // Keep full ISO when present so last-updated time is not lost.
  return raw;
}

/** Invoice # matches Sales export convention: the linked sale's numeric id. */
export function invoiceNumberFromSaleId(saleId: unknown): string {
  if (saleId == null || saleId === "") return "";
  const n = typeof saleId === "number" ? saleId : parseInt(String(saleId), 10);
  return Number.isFinite(n) && n > 0 ? String(n) : "";
}

export function mapCustomOrderToExportRow(order: CustomOrderExportSource): CustomOrderExportRow {
  const saleId = invoiceNumberFromSaleId(order.saleId);
  return {
    "Order ID": order.id,
    "Order Date": formatOrderDate(order.requestedDate, order.createdAt),
    "Last Updated": formatUpdatedAt(order.updatedAt),
    "Customer Name": cellValue(order.customerName),
    "Customer Phone": cellValue(order.customerMobile),
    "Order Name / Description": cellValue(order.description),
    "Metal Type": cellValue(order.metalType),
    "Purity": cellValue(order.purity),
    "Gross Weight": cellValue(order.grossWeight),
    "Net Weight": cellValue(order.netWeight),
    "Making Charge Type": cellValue(order.makingChargeType),
    "Making Charge Value": cellValue(order.makingChargeValue),
    "Agreed Price": cellValue(order.agreedPrice),
    "Status": cellValue(order.status),
    "Linked Sale ID": saleId,
    "Invoice Number": saleId,
  };
}

export function buildCustomOrderExportRows(orders: CustomOrderExportSource[]): CustomOrderExportRow[] {
  return orders.map(mapCustomOrderToExportRow);
}

/** Sheet matrix: header row always present; empty export still has column names. */
export function customOrderExportSheetMatrix(orders: CustomOrderExportSource[]): (string | number)[][] {
  const headers = [...CUSTOM_ORDER_EXPORT_COLUMNS];
  const rows = buildCustomOrderExportRows(orders);
  if (rows.length === 0) return [headers];
  return [
    headers,
    ...rows.map((row) => CUSTOM_ORDER_EXPORT_COLUMNS.map((col) => row[col])),
  ];
}

export function customOrderExportFilename(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `Custom_Orders_${y}-${m}-${d}.xlsx`;
}
