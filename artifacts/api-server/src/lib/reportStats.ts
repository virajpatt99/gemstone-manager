import { sql } from "drizzle-orm";
import { ACTIVE_VALID_SALE_STATUSES } from "./saleAccountingRules";

/** Business reporting timezone (shop location). */
export const REPORT_TIMEZONE = "Asia/Kolkata";

/** Active sale statuses that count toward revenue (excludes voided). */
export const ACTIVE_SALE_STATUSES = ACTIVE_VALID_SALE_STATUSES;

export type DateRange = { start: string; endExclusive: string };

export function localYmd(date = new Date(), timeZone = REPORT_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

export function localDateParts(date = new Date(), timeZone = REPORT_TIMEZONE) {
  const ymd = localYmd(date, timeZone);
  const [y, m, d] = ymd.split("-").map(Number);
  return { y, m, d, ymd };
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function dayRangeLocal(date = new Date()): DateRange {
  const { ymd } = localDateParts(date);
  return { start: ymd, endExclusive: addDaysYmd(ymd, 1) };
}

export function monthRangeLocal(date = new Date()): DateRange {
  const { y, m } = localDateParts(date);
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const endExclusive =
    m === 12
      ? `${y + 1}-01-01`
      : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { start, endExclusive };
}

export function yearRangeLocal(date = new Date()): DateRange {
  const { y } = localDateParts(date);
  return { start: `${y}-01-01`, endExclusive: `${y + 1}-01-01` };
}

export function customRangeLocal(from: string, to: string): DateRange {
  return { start: from, endExclusive: addDaysYmd(to, 1) };
}

export type MetalStatRow = {
  metalType: string;
  count: number;
  totalAmount: number;
  totalWeight: number;
};

export type PeriodTotals = {
  billCount: number;
  totalAmount: number;
  totalWeight: number;
};

const REPORT_METALS = ["gold", "silver", "diamond", "platinum", "other"] as const;

/** Total grams on a sale line = per-piece net weight × pieces sold (3 dp). */
export function computeReportLineWeightGrams(
  netWeight: string | number | null | undefined,
  pcs: string | number | null | undefined,
): number {
  const w = parseFloat(String(netWeight ?? "").trim());
  if (!Number.isFinite(w) || w < 0) return 0;
  const parsed = parseInt(String(pcs ?? 1), 10);
  const q = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  return Math.round(w * q * 1000) / 1000;
}

/** Shared sales reporting core — filters by business sale_date, not created_at. */
export function salesReportByMetalSql(range: DateRange, metalType?: string) {
  const metalFilter =
    metalType && metalType !== "all"
      ? sql`AND LOWER(COALESCE(si.metal_type, p.metal_type, 'other')) = ${metalType.toLowerCase()}`
      : sql``;

  return sql`
    SELECT
      LOWER(COALESCE(si.metal_type, p.metal_type, 'other')) AS metal_type,
      COUNT(DISTINCT s.id)::int AS bill_count,
      COALESCE(SUM(
        CAST(COALESCE(NULLIF(TRIM(COALESCE(si.line_total, '')), ''), s.total_amount::text) AS DECIMAL)
      ), 0) AS total_amount,
      COALESCE(SUM(
        CAST(COALESCE(NULLIF(TRIM(COALESCE(si.net_weight, p.weight::text, '')), ''), '0') AS DECIMAL)
        * COALESCE(NULLIF(si.pcs, 0), 1)
      ), 0) AS total_weight
    FROM sales s
    LEFT JOIN sale_items si ON si.sale_id = s.id
    JOIN products p ON p.id = COALESCE(si.product_id, s.product_id)
    WHERE s.sale_date >= ${range.start}::date
      AND s.sale_date < ${range.endExclusive}::date
      AND s.status IN ('pending', 'partial', 'completed')
      AND s.voided_at IS NULL
      ${metalFilter}
    GROUP BY LOWER(COALESCE(si.metal_type, p.metal_type, 'other'))
    ORDER BY total_amount DESC
  `;
}

/** All-metals header totals — each sale counted once for bills/revenue. */
export function salesPeriodTotalsSql(range: DateRange) {
  return sql`
    SELECT
      COUNT(*)::int AS bill_count,
      COALESCE(SUM(per_sale.rev), 0) AS total_amount,
      COALESCE(SUM(per_sale.item_weight), 0) AS total_weight
    FROM (
      SELECT
        s.id,
        MAX(CAST(s.total_amount AS DECIMAL)) AS rev,
        COALESCE(SUM(
          CAST(COALESCE(NULLIF(TRIM(COALESCE(si.net_weight, p.weight::text, '')), ''), '0') AS DECIMAL)
          * COALESCE(NULLIF(si.pcs, 0), 1)
        ), 0) AS item_weight
      FROM sales s
      LEFT JOIN sale_items si ON si.sale_id = s.id
      JOIN products p ON p.id = COALESCE(si.product_id, s.product_id)
      WHERE s.sale_date >= ${range.start}::date
        AND s.sale_date < ${range.endExclusive}::date
        AND s.status IN ('pending', 'partial', 'completed')
        AND s.voided_at IS NULL
      GROUP BY s.id
    ) per_sale
  `;
}

export function mapPeriodTotals(row: Record<string, unknown> | undefined): PeriodTotals {
  return {
    billCount: Number(row?.bill_count ?? 0),
    totalAmount: parseFloat(String(row?.total_amount ?? 0)),
    totalWeight: parseFloat(String(row?.total_weight ?? 0)),
  };
}

export function mapMetalStatRows(rows: Array<Record<string, unknown>>): MetalStatRow[] {
  const map: Record<string, MetalStatRow> = {};
  for (const r of rows) {
    const metal = String(r.metal_type ?? "other").toLowerCase();
    map[metal] = {
      metalType: metal,
      count: Number(r.bill_count ?? 0),
      totalAmount: parseFloat(String(r.total_amount ?? 0)),
      totalWeight: parseFloat(String(r.total_weight ?? 0)),
    };
  }
  return REPORT_METALS.map((m) => map[m] ?? {
    metalType: m,
    count: 0,
    totalAmount: 0,
    totalWeight: 0,
  });
}

/** Export/detail rows for the same reporting window. */
export function salesExportRowsSql(range: DateRange, metalType?: string) {
  const metalFilter =
    metalType && metalType !== "all"
      ? sql`AND LOWER(COALESCE(si.metal_type, p.metal_type, 'other')) = ${metalType.toLowerCase()}`
      : sql``;

  return sql`
    SELECT
      s.id,
      s.sale_date,
      s.total_amount,
      s.advance_paid,
      s.remaining_amount,
      s.status,
      s.payment_method,
      s.metal_rate,
      s.metal_value,
      s.making_charge_amount,
      s.gst_amount,
      s.notes,
      s.created_at,
      s.invoice_number,
      s.invoice_book,
      c.name AS customer_name,
      c.mobile AS customer_mobile,
      c.city AS customer_city,
      c.address AS customer_address,
      COALESCE(
        NULLIF(TRIM(COALESCE(si.product_name, '')), ''),
        NULLIF(TRIM(COALESCE(si.description, '')), ''),
        p.name
      ) AS product_name,
      COALESCE(NULLIF(TRIM(COALESCE(si.category, '')), ''), p.category::text) AS product_category,
      LOWER(COALESCE(si.metal_type, p.metal_type, 'other')) AS metal_type,
      COALESCE(NULLIF(TRIM(COALESCE(si.net_weight, p.weight::text, '')), ''), '') AS product_weight,
      ROUND(
        CAST(COALESCE(NULLIF(TRIM(COALESCE(si.net_weight, p.weight::text, '')), ''), '0') AS DECIMAL)
        * COALESCE(NULLIF(si.pcs, 0), 1),
        3
      ) AS total_line_weight,
      COALESCE(NULLIF(TRIM(COALESCE(si.purity, '')), ''), p.purity) AS product_purity,
      COALESCE(si.pcs, 1) AS pcs,
      COALESCE(si.metal_value, s.metal_value::text) AS item_metal_value,
      COALESCE(si.making_charge_amount, s.making_charge_amount::text) AS item_making_charge_amount,
      si.pricing_mode AS item_pricing_mode,
      si.design_price AS item_design_price,
      COALESCE(si.gst_amount, s.gst_amount::text) AS item_gst_amount,
      COALESCE(NULLIF(TRIM(COALESCE(si.line_total, '')), ''), s.total_amount::text) AS line_total,
      u.name AS sold_by_name
    FROM sales s
    JOIN customers c ON c.id = s.customer_id
    LEFT JOIN sale_items si ON si.sale_id = s.id
    JOIN products p ON p.id = COALESCE(si.product_id, s.product_id)
    LEFT JOIN users u ON u.id = s.sold_by
    WHERE s.sale_date >= ${range.start}::date
      AND s.sale_date < ${range.endExclusive}::date
      AND s.status IN ('pending', 'partial', 'completed')
      AND s.voided_at IS NULL
      ${metalFilter}
    ORDER BY s.sale_date DESC, s.id DESC, si.id
  `;
}
