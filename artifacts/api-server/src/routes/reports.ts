import { Router } from "express";
import { db, auditLogsTable } from "@workspace/db";
import { requireRole } from "../middlewares/auth";
import { desc } from "drizzle-orm";
import * as XLSX from "xlsx";
import { logger } from "../lib/logger";
import { insertAuditLog } from "../lib/auditLog";
import {
  customRangeLocal,
  dayRangeLocal,
  mapMetalStatRows,
  mapPeriodTotals,
  monthRangeLocal,
  salesExportRowsSql,
  salesPeriodTotalsSql,
  salesReportByMetalSql,
  yearRangeLocal,
} from "../lib/reportStats";

const router = Router();

export async function writeAuditLog(userId: number | null, userName: string | null, action: string, entity: string, entityId: number | null, details?: any) {
  try {
    await insertAuditLog(db, userId, userName, action, entity, entityId, details);
  } catch (err) {
    logger.error({ err }, "Audit log write error");
  }
}

router.get("/reports/metal-stats", requireRole("owner", "manager"), async (_req, res) => {
  try {
    const queryPeriod = async (range: { start: string; endExclusive: string }) => {
      const [metalRows, totalRows] = await Promise.all([
        db.execute(salesReportByMetalSql(range)),
        db.execute(salesPeriodTotalsSql(range)),
      ]);
      return {
        metals: mapMetalStatRows(metalRows.rows as Array<Record<string, unknown>>),
        totals: mapPeriodTotals(totalRows.rows[0] as Record<string, unknown> | undefined),
      };
    };

    const [dailyPack, monthlyPack, yearlyPack] = await Promise.all([
      queryPeriod(dayRangeLocal()),
      queryPeriod(monthRangeLocal()),
      queryPeriod(yearRangeLocal()),
    ]);

    res.json({
      daily: dailyPack.metals,
      monthly: monthlyPack.metals,
      yearly: yearlyPack.metals,
      totals: {
        daily: dailyPack.totals,
        monthly: monthlyPack.totals,
        yearly: yearlyPack.totals,
      },
    });
  } catch (err) {
    logger.error({ err }, "Metal stats error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/reports/export", requireRole("owner", "manager"), async (req, res) => {
  try {
    const { year, metalType, from, to } = req.query as Record<string, string>;

    let range: { start: string; endExclusive: string };
    let fileLabel: string;

    if (from && to) {
      range = customRangeLocal(from, to);
      fileLabel = `${from}_to_${to}`;
    } else {
      const selectedYear = year ? parseInt(year, 10) : new Date().getFullYear();
      range = { start: `${selectedYear}-01-01`, endExclusive: `${selectedYear + 1}-01-01` };
      fileLabel = String(selectedYear);
    }

    const rows = await db.execute(salesExportRowsSql(range, metalType));
    const allSales = rows.rows as any[];

    const toRow = (s: any) => ({
      "Invoice #": s.id,
      "Invoice Number": s.invoice_number ?? "",
      "Invoice Book": s.invoice_book
        ? String(s.invoice_book).charAt(0).toUpperCase() + String(s.invoice_book).slice(1)
        : "",
      "Date": s.sale_date,
      "Customer Name": s.customer_name ?? "",
      "Mobile": s.customer_mobile ?? "",
      "City": s.customer_city ?? s.customer_address ?? "",
      "Product": s.product_name ?? "",
      "Category": s.product_category ?? "",
      "Metal Type": s.metal_type ?? "",
      "Pcs": s.pcs ?? 1,
      "Weight (g)": s.product_weight ?? "",
      "Purity": s.product_purity ?? "",
      "Metal Rate": s.metal_rate ?? "",
      "Metal Value": s.item_metal_value ?? "",
      "Making Charge": s.item_making_charge_amount ?? "",
      "Design Price": s.item_pricing_mode === "fixed_design_price" ? (s.item_design_price ?? "") : "",
      "GST": s.item_gst_amount ?? "",
      "Item Total": s.line_total ?? "",
      "Bill Total": s.total_amount ?? "",
      "Advance Paid": s.advance_paid ?? "",
      "Remaining": s.remaining_amount ?? "",
      "Payment Method": s.payment_method ?? "cash",
      "Status": s.status ?? "",
      "Staff": s.sold_by_name ?? "",
      "Notes": s.notes ?? "",
    });

    const wb = XLSX.utils.book_new();
    const allData = allSales.map(toRow);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allData), "All Sales");

    const metals = ["gold", "silver", "diamond", "platinum", "other"];
    for (const m of metals) {
      const filtered = allSales.filter((s) => (s.metal_type ?? "other") === m);
      if (filtered.length > 0) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filtered.map(toRow)), m.charAt(0).toUpperCase() + m.slice(1));
      }
    }

    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    const filename = `Sales_${fileLabel}${metalType && metalType !== "all" ? `_${metalType}` : ""}.xlsx`;
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    logger.error({ err }, "Export error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/reports/audit-logs", requireRole("owner"), async (_req, res) => {
  try {
    const logs = await db.select().from(auditLogsTable).orderBy(desc(auditLogsTable.createdAt)).limit(200);
    res.json(logs);
  } catch (err) {
    logger.error({ err }, "Audit logs error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
