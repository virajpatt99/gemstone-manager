import { Router } from "express";
import { db, customersTable, salesTable, productsTable, historicalBillsTable, usersTable } from "@workspace/db";
import { eq, ilike, or, sql } from "drizzle-orm";
import { requireAuth, requireStaff, requireManagement, requireOwner } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { getSaleItems } from "../lib/saleItems";
import bcrypt from "bcryptjs";
import { resolveCustomerIdForUser, customerOwnsRecord, linkCustomerToUser } from "../lib/customerAccess";

const router = Router();

router.get("/customers/me", requireAuth, async (req, res) => {
  try {
    const user = req.session.user!;
    if (user.role !== "customer") {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const customerId = await resolveCustomerIdForUser(user);
    if (!customerId) {
      res.status(404).json({ error: "No customer record linked to this account" });
      return;
    }
    const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, customerId));
    if (!customer) { res.status(404).json({ error: "Not found" }); return; }
    res.json(customer);
  } catch (err) {
    logger.error({ err }, "Get customer me error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/customers", requireStaff, async (req, res) => {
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

router.post("/customers/sync-from-bills", requireManagement, async (req, res) => {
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
        // historical_bills.city is the invoice city field — map to customers.city,
        // never to address (invoice renders city only and must not substitute address).
        await db.insert(customersTable).values({
          name,
          mobile,
          city: bill.city?.trim() || null,
        });
        created++;
      }
    }

    res.json({ success: true, created, skipped });
  } catch (err) {
    logger.error({ err }, "Sync customers from bills error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/customers", requireStaff, async (req, res) => {
  try {
    const { name, mobile, address, city, notes, gender, gstin } = req.body;
    if (mobile) {
      const [existing] = await db.select().from(customersTable).where(eq(customersTable.mobile, mobile)).limit(1);
      if (existing) {
        res.status(409).json({ error: "exists", existing });
        return;
      }
    }
    const gstinNorm = gstin != null && String(gstin).trim() ? String(gstin).trim().toUpperCase() : null;
    const [customer] = await db.insert(customersTable).values({
      name,
      mobile,
      address: address?.trim() || null,
      city: city?.trim() || null,
      notes,
      gender: gender ?? "unknown",
      gstin: gstinNorm,
    }).returning();
    res.status(201).json(customer);
  } catch (err) {
    logger.error({ err }, "Create customer error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/customers/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const user = req.session.user!;
    if (user.role === "customer") {
      const owns = await customerOwnsRecord(user, id);
      if (!owns) { res.status(403).json({ error: "Forbidden" }); return; }
    } else if (!["owner", "manager", "worker"].includes(user.role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, id));
    if (!customer) { res.status(404).json({ error: "Not found" }); return; }
    res.json(customer);
  } catch (err) {
    logger.error({ err }, "Get customer error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/customers/:id", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const { name, mobile, address, city, notes, gender, gstin } = req.body;
    const updateData: Record<string, any> = {};
    if (name !== undefined) updateData.name = name;
    if (mobile !== undefined) updateData.mobile = mobile;
    if (address !== undefined) updateData.address = address;
    if (city !== undefined) updateData.city = city?.trim() || null;
    if (notes !== undefined) updateData.notes = notes;
    if (gender !== undefined) updateData.gender = gender;
    if (gstin !== undefined) {
      updateData.gstin = gstin != null && String(gstin).trim() ? String(gstin).trim().toUpperCase() : null;
    }
    const [customer] = await db.update(customersTable).set(updateData).where(eq(customersTable.id, id)).returning();
    if (!customer) { res.status(404).json({ error: "Not found" }); return; }
    res.json(customer);
  } catch (err) {
    logger.error({ err }, "Update customer error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/customers/:id/create-account", requireOwner, async (req, res) => {
  try {
    const customerId = parseInt(req.params.id as string);
    const { pin, name, mobile } = req.body;
    if (!pin || String(pin).length < 4) {
      res.status(400).json({ error: "PIN required (minimum 4 digits)" });
      return;
    }
    const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, customerId));
    if (!customer) {
      res.status(404).json({ error: "Customer not found" });
      return;
    }
    if (customer.userId != null) {
      res.status(409).json({ error: "Customer already has a linked login account" });
      return;
    }
    const accountName = (typeof name === "string" && name.trim()) ? name.trim() : customer.name;
    const accountMobile = (typeof mobile === "string" && mobile.trim()) ? mobile.trim() : customer.mobile;
    if (!accountMobile) {
      res.status(400).json({ error: "Customer mobile is required to create a login account" });
      return;
    }
    const pinHash = await bcrypt.hash(String(pin), 10);
    const [user] = await db.insert(usersTable).values({
      name: accountName,
      mobile: accountMobile,
      pinHash,
      role: "customer",
    }).returning();
    const linked = await linkCustomerToUser(customerId, user.id);
    if (!linked) {
      await db.delete(usersTable).where(eq(usersTable.id, user.id));
      res.status(409).json({ error: "Failed to link login to customer record" });
      return;
    }
    res.status(201).json({
      userId: user.id,
      customerId,
      name: user.name,
      mobile: user.mobile,
      role: user.role,
    });
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "Mobile number already used by another login account" });
      return;
    }
    logger.error({ err }, "Create customer account error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/customers/:id/sales", requireAuth, async (req, res) => {
  try {
    const customerId = parseInt(req.params.id as string);
    const user = req.session.user!;
    if (user.role === "customer") {
      const owns = await customerOwnsRecord(user, customerId);
      if (!owns) { res.status(403).json({ error: "Forbidden" }); return; }
    } else if (!["owner", "manager", "worker"].includes(user.role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const sales = await db.select().from(salesTable).where(eq(salesTable.customerId, customerId)).orderBy(salesTable.createdAt);
    const withNames = await Promise.all(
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
    res.json(withNames);
  } catch (err) {
    logger.error({ err }, "Get customer sales error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
