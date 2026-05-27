import { Router } from "express";
import { db, customersTable, salesTable, productsTable, historicalBillsTable } from "@workspace/db";
import { eq, ilike, or, sql } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { logger } from "../lib/logger";

const router = Router();

router.get("/customers", requireAuth, async (req, res) => {
  try {
    const { search } = req.query as Record<string, string>;
    let query = db.select().from(customersTable).$dynamic();
    if (search) query = query.where(or(ilike(customersTable.name, `%${search}%`), ilike(customersTable.mobile, `%${search}%`)));
    const customers = await query.orderBy(customersTable.name);
    res.json(customers);
  } catch (err) {
    logger.error({ err }, "List customers error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/customers/sync-from-bills", requireAuth, async (req, res) => {
  try {
    const bills = await db
      .select({
        customerName: historicalBillsTable.customerName,
        customerMobile: historicalBillsTable.customerMobile,
        city: historicalBillsTable.city,
      })
      .from(historicalBillsTable)
      .where(sql`${historicalBillsTable.importSource} LIKE 'excel:%'`);

    const seen = new Set<string>();
    const unique = bills.filter((b) => {
      if (!b.customerName?.trim()) return false;
      const key = (b.customerMobile?.trim() || b.customerName.trim()).toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    let created = 0;
    let skipped = 0;

    for (const bill of unique) {
      const name = bill.customerName.trim();
      const mobile = bill.customerMobile?.trim() ?? "";

      let existing: any = null;
      if (mobile) {
        [existing] = await db.select().from(customersTable).where(eq(customersTable.mobile, mobile)).limit(1);
      }
      if (!existing) {
        [existing] = await db.select().from(customersTable).where(ilike(customersTable.name, name)).limit(1);
      }

      if (existing) {
        skipped++;
      } else {
        await db.insert(customersTable).values({
          name,
          mobile,
          address: bill.city?.trim() || undefined,
        });
        created++;
      }
    }

    res.json({ success: true, created, skipped });
  } catch (err) {
    logger.error({ err }, "Sync customers from bills error");
    res.status(500).json({ error: (err as Error).message ?? "Sync failed" });
  }
});

router.post("/customers", requireAuth, async (req, res) => {
  try {
    const { name, mobile, address, notes, gender } = req.body;
    if (mobile) {
      const [existing] = await db.select().from(customersTable).where(eq(customersTable.mobile, mobile)).limit(1);
      if (existing) {
        res.status(409).json({ error: "exists", existing });
        return;
      }
    }
    const [customer] = await db.insert(customersTable).values({ name, mobile, address, notes, gender: gender ?? "unknown" }).returning();
    res.status(201).json(customer);
  } catch (err) {
    logger.error({ err }, "Create customer error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/customers/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, id));
    if (!customer) { res.status(404).json({ error: "Not found" }); return; }
    res.json(customer);
  } catch (err) {
    logger.error({ err }, "Get customer error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/customers/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const { name, mobile, address, notes, gender } = req.body;
    const updateData: Record<string, any> = {};
    if (name !== undefined) updateData.name = name;
    if (mobile !== undefined) updateData.mobile = mobile;
    if (address !== undefined) updateData.address = address;
    if (notes !== undefined) updateData.notes = notes;
    if (gender !== undefined) updateData.gender = gender;
    const [customer] = await db.update(customersTable).set(updateData).where(eq(customersTable.id, id)).returning();
    if (!customer) { res.status(404).json({ error: "Not found" }); return; }
    res.json(customer);
  } catch (err) {
    logger.error({ err }, "Update customer error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/customers/:id/sales", requireAuth, async (req, res) => {
  try {
    const customerId = parseInt(req.params.id as string);
    const sales = await db.select().from(salesTable).where(eq(salesTable.customerId, customerId)).orderBy(salesTable.createdAt);
    const withNames = await Promise.all(
      sales.map(async (s) => {
        const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, s.customerId));
        const [product] = await db.select().from(productsTable).where(eq(productsTable.id, s.productId));
        return {
          ...s,
          customerName: customer?.name ?? null,
          customerMobile: customer?.mobile ?? null,
          productName: product?.name ?? null,
          productCategory: product?.category ?? null,
        };
      })
    );
    res.json(withNames);
  } catch (err) {
    logger.error({ err }, "Get customer sales error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
