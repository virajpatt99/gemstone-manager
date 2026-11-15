import { Router } from "express";
import { db, productsTable, customersTable, salesTable } from "@workspace/db";
import { eq, sum, count, desc, gte, and, lt } from "drizzle-orm";
import { inventoryCatalogWhere, lowStockAlertWhere } from "../lib/inventoryStock";
import { requireRole, requireStaff } from "../middlewares/auth";
import { sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { getSaleItems } from "../lib/saleItems";
import { activeValidSaleWhere, collectibleReceivableWhere } from "../lib/saleAccounting";

const router = Router();

router.get("/dashboard/today-stats", requireRole("owner", "manager"), async (_req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const activeToday = and(
      gte(salesTable.createdAt, today),
      lt(salesTable.createdAt, tomorrow),
      activeValidSaleWhere(),
    );
    const [billsRow] = await db.select({ count: count() }).from(salesTable).where(activeToday);
    const [amountRow] = await db.select({ total: sum(salesTable.totalAmount) }).from(salesTable).where(activeToday);
    const [receivableRow] = await db
      .select({ remaining: sum(salesTable.remainingAmount) })
      .from(salesTable)
      .where(collectibleReceivableWhere());
    const pendingAmount = parseFloat(String(receivableRow?.remaining ?? 0));
    const teamToday = await db.execute(sql`
      SELECT u.name, u.role, a.clock_in, a.clock_out
      FROM users u
      LEFT JOIN attendance a ON a.user_id = u.id AND a.date = CURRENT_DATE
      WHERE u.role IN ('worker', 'manager')
      ORDER BY u.name ASC
    `);
    res.json({
      billsToday: Number(billsRow?.count ?? 0),
      amountToday: parseFloat(String(amountRow?.total ?? 0)),
      pendingAmount,
      teamToday: teamToday.rows,
    });
  } catch (err) {
    logger.error({ err }, "Today stats error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/dashboard/summary", requireRole("owner", "worker", "manager"), async (_req, res) => {
  try {
    const catalogWhere = inventoryCatalogWhere();
    const [totalProductsRow] = await db.select({ count: count() }).from(productsTable).where(catalogWhere);
    const [totalCustomersRow] = await db.select({ count: count() }).from(customersTable);
    const activeSalesFilter = activeValidSaleWhere();
    const [totalSalesRow] = await db.select({ count: count() }).from(salesTable).where(activeSalesFilter);
    const [revenueRow] = await db.select({ total: sum(salesTable.totalAmount) }).from(salesTable).where(activeSalesFilter);
    const [receivableRow] = await db
      .select({ remaining: sum(salesTable.remainingAmount) })
      .from(salesTable)
      .where(collectibleReceivableWhere());
    const lowStockRow = await db.select({ count: count() }).from(productsTable).where(lowStockAlertWhere());

    const categoryCountsRaw = await db
      .select({ category: productsTable.category, count: count() })
      .from(productsTable)
      .where(catalogWhere)
      .groupBy(productsTable.category);

    const pendingAmount = parseFloat(String(receivableRow?.remaining ?? 0));

    res.json({
      totalProducts: Number(totalProductsRow.count),
      totalCustomers: Number(totalCustomersRow.count),
      totalSales: Number(totalSalesRow.count),
      totalRevenue: parseFloat(String(revenueRow?.total ?? 0)),
      pendingAmount,
      lowStockCount: Number(lowStockRow[0].count),
      categoryCounts: categoryCountsRaw.map((c) => ({ category: c.category, count: Number(c.count) })),
    });
  } catch (err) {
    logger.error({ err }, "Dashboard summary error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/dashboard/recent-sales", requireStaff, async (_req, res) => {
  try {
    const sales = await db.select().from(salesTable).orderBy(desc(salesTable.createdAt)).limit(10);
    const enriched = await Promise.all(
      sales.map(async (s) => {
        const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, s.customerId));
        const [product] = await db.select().from(productsTable).where(eq(productsTable.id, s.productId));
        const items = await getSaleItems(s, product);
        return {
          ...s,
          customerName: customer?.name ?? null,
          customerMobile: customer?.mobile ?? null,
          productName: items[0]?.productName ?? product?.name ?? null,
          productCategory: items[0]?.productCategory ?? product?.category ?? null,
          items,
        };
      })
    );
    res.json(enriched);
  } catch (err) {
    logger.error({ err }, "Recent sales error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/dashboard/pending-payments", requireStaff, async (_req, res) => {
  try {
    const all = await db.select().from(salesTable)
      .where(collectibleReceivableWhere())
      .orderBy(desc(salesTable.createdAt))
      .limit(40);
    const enriched = await Promise.all(
      all.map(async (s) => {
        const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, s.customerId));
        const [product] = await db.select().from(productsTable).where(eq(productsTable.id, s.productId));
        const items = await getSaleItems(s, product);
        return {
          ...s,
          customerName: customer?.name ?? null,
          customerMobile: customer?.mobile ?? null,
          productName: items[0]?.productName ?? product?.name ?? null,
          productCategory: items[0]?.productCategory ?? product?.category ?? null,
          items,
        };
      })
    );
    res.json(enriched);
  } catch (err) {
    logger.error({ err }, "Pending payments error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/dashboard/inventory-alerts", requireStaff, async (_req, res) => {
  try {
    const products = await db
      .select()
      .from(productsTable)
      .where(lowStockAlertWhere())
      .orderBy(productsTable.quantity);
    res.json(products);
  } catch (err) {
    logger.error({ err }, "Inventory alerts error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
