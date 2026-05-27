import { Router } from "express";
import { db, salesTable, paymentsTable, customersTable, productsTable, historicalBillsTable } from "@workspace/db";
import { eq, desc, sql, and } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { logger } from "../lib/logger";

const router = Router();

async function enrichSale(s: any) {
  const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, s.customerId));
  const [product] = await db.select().from(productsTable).where(eq(productsTable.id, s.productId));

  // Fetch raw-SQL-only columns not in Drizzle schema
  const extras = await db.execute(sql`
    SELECT payment_method, metal_rate, metal_value, making_charge_amount,
           making_charge_type, making_charge_value, gst_amount,
           sold_by, bill_photo_url
    FROM sales WHERE id = ${s.id}
  `);
  const extra = (extras.rows[0] ?? {}) as any;

  let soldByName: string | null = null;
  if (extra.sold_by) {
    const workerRes = await db.execute(sql`SELECT name FROM users WHERE id = ${extra.sold_by}`);
    soldByName = (workerRes.rows[0] as any)?.name ?? null;
  }

  return {
    ...s,
    customerName: customer?.name ?? null,
    customerMobile: customer?.mobile ?? null,
    productName: product?.name ?? null,
    productCategory: product?.category ?? null,
    ...extra,
    soldByName,
  };
}

// Worker sales stats — must be before /:id routes
router.get("/sales/stats/by-worker", requireAuth, async (req, res) => {
  try {
    const stats = await db.execute(sql`
      SELECT s.sold_by as user_id, u.name as user_name,
             COUNT(s.id)::int as sales_count,
             COALESCE(SUM(CAST(s.total_amount AS DECIMAL)), 0)::text as total_amount
      FROM sales s
      LEFT JOIN users u ON u.id = s.sold_by
      WHERE s.sold_by IS NOT NULL
      GROUP BY s.sold_by, u.name
      ORDER BY COUNT(s.id) DESC
    `);
    res.json(stats.rows);
  } catch (err) {
    logger.error({ err }, "Worker sales stats error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/sales", requireAuth, async (req, res) => {
  try {
    const { status, soldBy } = req.query as Record<string, string>;
    const sessionUser = req.session.user!;

    const conditions: any[] = [];
    if (status) conditions.push(eq(salesTable.status, status as any));
    if (sessionUser.role === "customer") conditions.push(eq(salesTable.customerId, sessionUser.id));
    if (soldBy) conditions.push(sql`sold_by = ${parseInt(soldBy)}`);

    let query = db.select().from(salesTable).$dynamic();
    if (conditions.length) query = query.where(and(...conditions));
    const sales = await query.orderBy(desc(salesTable.createdAt));
    const enriched = await Promise.all(sales.map(enrichSale));
    res.json(enriched);
  } catch (err) {
    logger.error({ err }, "List sales error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/sales", requireAuth, async (req, res) => {
  try {
    const { customerId, productId, saleDate, totalAmount, advancePaid, notes,
      paymentMethod, metalRate, metalValue, makingChargeAmount, makingChargeType, makingChargeValue, gstAmount,
      soldBy, billPhotoUrl } = req.body;
    const advance = parseFloat(advancePaid) || 0;
    const total = parseFloat(totalAmount);
    const remaining = total - advance;
    const status = remaining <= 0 ? "completed" : advance > 0 ? "partial" : "pending";
    const [sale] = await db.insert(salesTable).values({
      customerId,
      productId,
      saleDate,
      totalAmount: String(total),
      advancePaid: String(advance),
      remainingAmount: String(Math.max(0, remaining)),
      notes,
      status: status as any,
    }).returning();

    const resolvedSoldBy = soldBy ? parseInt(soldBy) : (req.session.user?.id ?? null);

    await db.execute(sql`
      UPDATE sales SET
        payment_method = ${paymentMethod || "cash"},
        metal_rate = ${metalRate ? String(metalRate) : null},
        metal_value = ${metalValue ? String(metalValue) : null},
        making_charge_amount = ${makingChargeAmount ? String(makingChargeAmount) : null},
        making_charge_type = ${makingChargeType || "fixed"},
        making_charge_value = ${makingChargeValue ? String(makingChargeValue) : null},
        gst_amount = ${gstAmount ? String(gstAmount) : null},
        sold_by = ${resolvedSoldBy},
        bill_photo_url = ${billPhotoUrl || null}
      WHERE id = ${sale.id}
    `);

    // Decrement product quantity; mark as sold when quantity reaches 0
    const [prod] = await db.select().from(productsTable).where(eq(productsTable.id, productId));
    if (prod) {
      const newQty = Math.max(0, prod.quantity - 1);
      await db.update(productsTable).set({ quantity: newQty }).where(eq(productsTable.id, productId));
      if (newQty === 0) {
        await db.execute(sql`UPDATE products SET status = 'sold' WHERE id = ${productId}`);
      }
    }

    // Always create a historical_bills record for every sale
    {
      const [cust] = await db.select().from(customersTable).where(eq(customersTable.id, customerId));
      const metalType = (prod as any)?.metal_type === "silver" ? "silver" : "gold";
      const billNum = `SALE-${String(sale.id).padStart(6, "0")}`;
      const itemDesc = prod ? `${prod.name} · ${(prod as any).purity ?? ""} · ${prod.weight}g` : "Jewelry Item";
      const [histBill] = await db.insert(historicalBillsTable).values({
        billNumber: billNum,
        customerName: cust?.name ?? "Unknown",
        customerMobile: cust?.mobile ?? null,
        billDate: saleDate || null,
        year: saleDate ? parseInt(saleDate.split("-")[0]) : new Date().getFullYear(),
        item: itemDesc,
        weight: prod?.weight ? String(prod.weight) : null,
        gstAmount: gstAmount ? String(gstAmount) : null,
        finalAmount: String(total),
        notes: notes || null,
        fileUrl: billPhotoUrl || null,
        fileType: billPhotoUrl ? "image" : null,
        importSource: `sale:${sale.id}`,
        uploadedBy: resolvedSoldBy ?? undefined,
      }).returning();
      if (histBill) {
        await db.execute(sql`UPDATE historical_bills SET bill_type = 'sales', metal_type = ${metalType} WHERE id = ${histBill.id}`);
      }
    }

    res.status(201).json(await enrichSale(sale));
  } catch (err) {
    logger.error({ err }, "Create sale error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/sales/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const [sale] = await db.select().from(salesTable).where(eq(salesTable.id, id));
    if (!sale) { res.status(404).json({ error: "Not found" }); return; }
    res.json(await enrichSale(sale));
  } catch (err) {
    logger.error({ err }, "Get sale error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/sales/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const { advancePaid, notes, status } = req.body;
    const updateData: Record<string, any> = {};
    if (notes !== undefined) updateData.notes = notes;
    if (status !== undefined) updateData.status = status;
    if (advancePaid !== undefined) {
      updateData.advancePaid = String(advancePaid);
      const [existing] = await db.select().from(salesTable).where(eq(salesTable.id, id));
      if (existing) {
        const remaining = parseFloat(existing.totalAmount) - parseFloat(String(advancePaid));
        updateData.remainingAmount = String(Math.max(0, remaining));
        updateData.status = remaining <= 0 ? "completed" : advancePaid > 0 ? "partial" : "pending";
      }
    }
    const [sale] = await db.update(salesTable).set(updateData).where(eq(salesTable.id, id)).returning();
    if (!sale) { res.status(404).json({ error: "Not found" }); return; }
    res.json(await enrichSale(sale));
  } catch (err) {
    logger.error({ err }, "Update sale error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/sales/:id/payments", requireAuth, async (req, res) => {
  try {
    const saleId = parseInt(req.params.id as string);
    const payments = await db.select().from(paymentsTable).where(eq(paymentsTable.saleId, saleId)).orderBy(desc(paymentsTable.createdAt));
    res.json(payments);
  } catch (err) {
    logger.error({ err }, "Get payments error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/sales/:id/payments", requireAuth, async (req, res) => {
  try {
    const saleId = parseInt(req.params.id as string);
    const { amount, paymentDate, notes } = req.body;
    const [payment] = await db.insert(paymentsTable).values({ saleId, amount: String(amount), paymentDate, notes }).returning();

    const [sale] = await db.select().from(salesTable).where(eq(salesTable.id, saleId));
    if (sale) {
      const newAdvance = parseFloat(sale.advancePaid) + parseFloat(String(amount));
      const remaining = parseFloat(sale.totalAmount) - newAdvance;
      await db.update(salesTable).set({
        advancePaid: String(newAdvance),
        remainingAmount: String(Math.max(0, remaining)),
        status: remaining <= 0 ? "completed" : "partial",
      }).where(eq(salesTable.id, saleId));
    }
    res.status(201).json(payment);
  } catch (err) {
    logger.error({ err }, "Add payment error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
