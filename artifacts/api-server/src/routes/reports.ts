import { Router } from "express";
import { db, auditLogsTable, salesTable, productsTable, customersTable, usersTable } from "@workspace/db";
import { requireRole, requireAuth } from "../middlewares/auth";
import { sql, desc, and, gte, lt } from "drizzle-orm";
import * as XLSX from "xlsx";
import { logger } from "../lib/logger";

const router = Router();

export async function writeAuditLog(userId: number | null, userName: string | null, action: string, entity: string, entityId: number | null, details?: any) {
  try {
    await db.insert(auditLogsTable).values({ userId, userName, action, entity, entityId: entityId ?? undefined, details: details ?? null });
  } catch (err) {
    logger.error({ err }, "Audit log write error");
  }
}

router.get("/reports/metal-stats", requireRole("owner", "manager"), async (req, res) => {
  try {
    const { period = "monthly" } = req.query as { period?: string };
    const now = new Date();

    let dayStart: Date, dayEnd: Date;
    let monthStart: Date, monthEnd: Date;
    let yearStart: Date, yearEnd: Date;

    dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    dayEnd = new Date(dayStart.getTime() + 86400000);
    monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    yearStart = new Date(now.getFullYear(), 0, 1);
    yearEnd = new Date(now.getFullYear() + 1, 0, 1);

    const queryMetal = async (start: Date, end: Date) => {
      const rows = await db.execute(sql`
        SELECT 
          COALESCE(p.metal_type, 'other') as metal_type,
          COUNT(s.id)::int as count,
          COALESCE(SUM(CAST(s.total_amount AS DECIMAL)), 0) as total_amount,
          COALESCE(SUM(CAST(p.weight AS DECIMAL)), 0) as total_weight
        FROM sales s
        JOIN products p ON p.id = s.product_id
        WHERE s.created_at >= ${start.toISOString()} AND s.created_at < ${end.toISOString()}
        GROUP BY p.metal_type
        ORDER BY total_amount DESC
      `);
      const map: Record<string, { count: number; total_amount: number; total_weight: number }> = {};
      for (const r of rows.rows as any[]) {
        map[r.metal_type] = {
          count: Number(r.count),
          total_amount: parseFloat(r.total_amount),
          total_weight: parseFloat(r.total_weight),
        };
      }
      const metals = ["gold", "silver", "diamond", "platinum", "other"];
      return metals.map((m) => ({
        metalType: m,
        count: map[m]?.count ?? 0,
        totalAmount: map[m]?.total_amount ?? 0,
        totalWeight: map[m]?.total_weight ?? 0,
      }));
    };

    const [daily, monthly, yearly] = await Promise.all([
      queryMetal(dayStart, dayEnd),
      queryMetal(monthStart, monthEnd),
      queryMetal(yearStart, yearEnd),
    ]);

    res.json({ daily, monthly, yearly });
  } catch (err) {
    logger.error({ err }, "Metal stats error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/reports/export", requireRole("owner", "manager"), async (req, res) => {
  try {
    const { year, metalType, from, to } = req.query as Record<string, string>;

    let rangeStart: Date;
    let rangeEnd: Date;
    let fileLabel: string;

    if (from && to) {
      rangeStart = new Date(from);
      rangeEnd = new Date(to);
      rangeEnd.setDate(rangeEnd.getDate() + 1);
      fileLabel = `${from}_to_${to}`;
    } else {
      const selectedYear = year ? parseInt(year) : new Date().getFullYear();
      rangeStart = new Date(selectedYear, 0, 1);
      rangeEnd = new Date(selectedYear + 1, 0, 1);
      fileLabel = String(selectedYear);
    }

    const rows = await db.execute(sql`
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
        c.name as customer_name,
        c.mobile as customer_mobile,
        c.city as customer_city,
        c.address as customer_address,
        p.name as product_name,
        p.category as product_category,
        COALESCE(p.metal_type, 'other') as metal_type,
        p.weight as product_weight,
        p.purity as product_purity,
        u.name as sold_by_name
      FROM sales s
      JOIN customers c ON c.id = s.customer_id
      JOIN products p ON p.id = s.product_id
      LEFT JOIN users u ON u.id = s.sold_by
      WHERE s.created_at >= ${rangeStart.toISOString()} AND s.created_at < ${rangeEnd.toISOString()}
      ${metalType && metalType !== "all" ? sql`AND COALESCE(p.metal_type, 'other') = ${metalType}` : sql``}
      ORDER BY s.created_at DESC
    `);

    const allSales = rows.rows as any[];

    const toRow = (s: any) => ({
      "Invoice #": s.id,
      "Date": s.sale_date,
      "Customer Name": s.customer_name ?? "",
      "Mobile": s.customer_mobile ?? "",
      "City": s.customer_city ?? s.customer_address ?? "",
      "Product": s.product_name ?? "",
      "Category": s.product_category ?? "",
      "Metal Type": s.metal_type ?? "",
      "Weight (g)": s.product_weight ?? "",
      "Purity": s.product_purity ?? "",
      "Metal Rate": s.metal_rate ?? "",
      "Metal Value": s.metal_value ?? "",
      "Making Charge": s.making_charge_amount ?? "",
      "GST": s.gst_amount ?? "",
      "Total Amount": s.total_amount ?? "",
      "Advance Paid": s.advance_paid ?? "",
      "Remaining": s.remaining_amount ?? "",
      "Payment Method": s.payment_method ?? "cash",
      "Status": s.status ?? "",
      "Staff": s.sold_by_name ?? "",
      "Notes": s.notes ?? "",
    });

    const wb = XLSX.utils.book_new();

    const allData = allSales.map(toRow);
    const wsAll = XLSX.utils.json_to_sheet(allData);
    XLSX.utils.book_append_sheet(wb, wsAll, "All Sales");

    const metals = ["gold", "silver", "diamond", "platinum", "other"];
    for (const m of metals) {
      const filtered = allSales.filter((s) => (s.metal_type ?? "other") === m);
      if (filtered.length > 0) {
        const ws = XLSX.utils.json_to_sheet(filtered.map(toRow));
        XLSX.utils.book_append_sheet(wb, ws, m.charAt(0).toUpperCase() + m.slice(1));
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
