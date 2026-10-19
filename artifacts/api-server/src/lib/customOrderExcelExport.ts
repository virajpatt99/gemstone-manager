/**
 * Pure helpers for Custom Orders Excel export (independent of Sales/Bills exports).
 */
import {
  addDaysYmd,
  customRangeLocal,
  type DateRange,
} from "./reportStats";

export const CUSTOM_ORDER_EXPORT_PERIODS = ["all", "day", "range", "month", "year"] as const;
export type CustomOrderExportPeriod = (typeof CUSTOM_ORDER_EXPORT_PERIODS)[number];
export const DEFAULT_CUSTOM_ORDER_EXPORT_PERIOD: CustomOrderExportPeriod = "all";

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

export function customOrderExportFilename(fileLabel = "all", now = new Date()): string {
  if (fileLabel && fileLabel !== "all") {
    return `Custom_Orders_${fileLabel}.xlsx`;
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `Custom_Orders_${y}-${m}-${d}.xlsx`;
}

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Strict calendar YMD (rejects 2026-13-40 and non-canonical strings). */
export function isValidYmd(value: unknown): value is string {
  if (typeof value !== "string" || !YMD_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y
    && dt.getUTCMonth() === m - 1
    && dt.getUTCDate() === d
  );
}

export type CustomOrderExportPeriodQuery = {
  period?: string;
  date?: string;
  from?: string;
  to?: string;
  year?: string;
  month?: string;
};

export type ParsedCustomOrderExportPeriod =
  | { ok: true; period: "all"; range: null; fileLabel: "all" }
  | { ok: true; period: Exclude<CustomOrderExportPeriod, "all">; range: DateRange; fileLabel: string }
  | { ok: false; error: string };

/**
 * Parse/validate export period query params.
 * Range uses inclusive start/end calendar days via endExclusive = to + 1 day (Asia/Kolkata reporting convention).
 */
export function parseCustomOrderExportPeriod(
  query: CustomOrderExportPeriodQuery,
): ParsedCustomOrderExportPeriod {
  const raw = (query.period ?? DEFAULT_CUSTOM_ORDER_EXPORT_PERIOD).trim().toLowerCase();
  const period = (raw || DEFAULT_CUSTOM_ORDER_EXPORT_PERIOD) as string;

  if (!CUSTOM_ORDER_EXPORT_PERIODS.includes(period as CustomOrderExportPeriod)) {
    return { ok: false, error: "Invalid export period" };
  }

  if (period === "all") {
    return { ok: true, period: "all", range: null, fileLabel: "all" };
  }

  if (period === "day") {
    const date = query.date?.trim() ?? "";
    if (!isValidYmd(date)) return { ok: false, error: "Invalid date" };
    return {
      ok: true,
      period: "day",
      range: { start: date, endExclusive: addDaysYmd(date, 1) },
      fileLabel: date,
    };
  }

  if (period === "range") {
    const from = query.from?.trim() ?? "";
    const to = query.to?.trim() ?? "";
    if (!isValidYmd(from) || !isValidYmd(to)) {
      return { ok: false, error: "Invalid date range" };
    }
    if (from > to) {
      return { ok: false, error: "End date must be on or after start date" };
    }
    const range = customRangeLocal(from, to);
    return { ok: true, period: "range", range, fileLabel: `${from}_to_${to}` };
  }

  if (period === "month") {
    const year = parseInt(String(query.year ?? ""), 10);
    const month = parseInt(String(query.month ?? ""), 10);
    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      return { ok: false, error: "Invalid year" };
    }
    if (!Number.isFinite(month) || month < 1 || month > 12) {
      return { ok: false, error: "Invalid month" };
    }
    const start = `${year}-${String(month).padStart(2, "0")}-01`;
    const endExclusive =
      month === 12
        ? `${year + 1}-01-01`
        : `${year}-${String(month + 1).padStart(2, "0")}-01`;
    return {
      ok: true,
      period: "month",
      range: { start, endExclusive },
      fileLabel: `${year}-${String(month).padStart(2, "0")}`,
    };
  }

  // year
  const year = parseInt(String(query.year ?? ""), 10);
  if (!Number.isFinite(year) || year < 2000 || year > 2100) {
    return { ok: false, error: "Invalid year" };
  }
  return {
    ok: true,
    period: "year",
    range: { start: `${year}-01-01`, endExclusive: `${year + 1}-01-01` },
    fileLabel: String(year),
  };
}

/** Whether UI should show a given date control for the selected period. */
export function exportPeriodShowsInput(
  period: CustomOrderExportPeriod,
  input: "day" | "from" | "to" | "month" | "year",
): boolean {
  if (period === "all") return false;
  if (period === "day") return input === "day";
  if (period === "range") return input === "from" || input === "to";
  if (period === "month") return input === "month" || input === "year";
  if (period === "year") return input === "year";
  return false;
}
