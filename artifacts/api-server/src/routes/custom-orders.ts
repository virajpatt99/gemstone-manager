import { Router } from "express";
import { db, customOrdersTable, customersTable, salesTable } from "@workspace/db";
import { eq, desc, and } from "drizzle-orm";
import { requireStaff, requireManagement } from "../middlewares/auth";
import { logger } from "../lib/logger";
import {
  canApproveRebill,
  canTransitionCustomOrderStatus,
  isCustomOrderStatus,
} from "../lib/customOrderRules";

const router = Router();

async function loadSaleSummary(id: number | null | undefined) {
  if (id == null) return null;
  const [s] = await db
    .select({
      id: salesTable.id,
      totalAmount: salesTable.totalAmount,
      status: salesTable.status,
      voidedAt: salesTable.voidedAt,
    })
    .from(salesTable)
    .where(eq(salesTable.id, id));
  if (!s) return null;
  return {
    id: s.id,
    totalAmount: s.totalAmount,
    voided: s.status === "voided" || s.voidedAt != null,
  };
}

async function enrichOrder(row: typeof customOrdersTable.$inferSelect) {
  const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, row.customerId));
  const sale = await loadSaleSummary(row.saleId);
  const replacementSale = await loadSaleSummary(row.replacementSaleId);
  return {
    ...row,
    customerName: customer?.name ?? null,
    customerMobile: customer?.mobile ?? null,
    saleTotal: sale?.totalAmount ?? null,
    fulfilmentSaleVoided: sale?.voided ?? false,
    replacementSaleVoided: replacementSale?.voided ?? false,
    replacementSaleTotal: replacementSale?.totalAmount ?? null,
  };
}

router.get("/custom-orders", requireStaff, async (req, res) => {
  try {
    const { status, customerId } = req.query as Record<string, string>;
    const conditions = [];
    if (status) {
      if (!isCustomOrderStatus(status)) {
        res.status(400).json({ error: "Invalid status filter" });
        return;
      }
      conditions.push(eq(customOrdersTable.status, status));
    }
    if (customerId) {
      const id = parseInt(customerId, 10);
      if (Number.isFinite(id)) conditions.push(eq(customOrdersTable.customerId, id));
    }
    let query = db.select().from(customOrdersTable).$dynamic();
    if (conditions.length) query = query.where(and(...conditions));
    const rows = await query.orderBy(desc(customOrdersTable.createdAt));
    res.json(await Promise.all(rows.map(enrichOrder)));
  } catch (err) {
    logger.error({ err }, "List custom orders error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/custom-orders/:id", requireStaff, async (req, res) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: "Invalid custom order ID" });
      return;
    }
    const [row] = await db.select().from(customOrdersTable).where(eq(customOrdersTable.id, id));
    if (!row) {
      res.status(404).json({ error: "Custom order not found" });
      return;
    }
    res.json(await enrichOrder(row));
  } catch (err) {
    logger.error({ err }, "Get custom order error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/custom-orders", requireStaff, async (req, res) => {
  try {
    const {
      customerId,
      description,
      category,
      metalType,
      purity,
      grossWeight,
      netWeight,
      makingChargeType,
      makingChargeValue,
      agreedPrice,
      notes,
      requestedDate,
    } = req.body;

    const cid = parseInt(String(customerId), 10);
    if (!Number.isFinite(cid) || cid <= 0 || !description?.trim()) {
      res.status(400).json({ error: "Customer and description are required" });
      return;
    }

    const [customer] = await db.select({ id: customersTable.id }).from(customersTable).where(eq(customersTable.id, cid));
    if (!customer) {
      res.status(400).json({ error: "Customer not found" });
      return;
    }

    const [created] = await db
      .insert(customOrdersTable)
      .values({
        customerId: cid,
        description: description.trim(),
        category: category?.trim() || null,
        metalType: metalType === "silver" ? "silver" : "gold",
        purity: purity?.trim() || null,
        grossWeight: grossWeight != null ? String(grossWeight) : null,
        netWeight: netWeight != null ? String(netWeight) : null,
        makingChargeType: makingChargeType === "percentage" ? "percentage" : "fixed",
        makingChargeValue: makingChargeValue != null ? String(makingChargeValue) : null,
        agreedPrice: agreedPrice != null ? String(agreedPrice) : null,
        notes: notes?.trim() || null,
        requestedDate: requestedDate || new Date().toISOString().split("T")[0],
        status: "requested",
        createdBy: req.session.user?.id ?? null,
      })
      .returning();

    res.status(201).json(await enrichOrder(created));
  } catch (err) {
    logger.error({ err }, "Create custom order error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/custom-orders/:id", requireStaff, async (req, res) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: "Invalid custom order ID" });
      return;
    }
    const [existing] = await db.select().from(customOrdersTable).where(eq(customOrdersTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Custom order not found" });
      return;
    }

    if (existing.status === "fulfilled" || existing.status === "cancelled") {
      res.status(409).json({ error: "This order cannot be edited in its current status" });
      return;
    }

    const { status, saleId, productId, notes, agreedPrice, makingChargeType, makingChargeValue, netWeight, grossWeight, purity } =
      req.body;
    const patch: Record<string, unknown> = {};

    if (status != null) {
      const next = String(status);
      if (!isCustomOrderStatus(next)) {
        res.status(400).json({ error: "Invalid status" });
        return;
      }
      if (next === "fulfilled") {
        res.status(400).json({ error: "Use a sale to fulfil this order" });
        return;
      }
      if (!canTransitionCustomOrderStatus(existing.status, next)) {
        res.status(400).json({ error: "Invalid status transition" });
        return;
      }
      patch.status = next;
    }

    if (saleId != null) {
      res.status(400).json({ error: "Link a sale by recording the bill from this order" });
      return;
    }

    if (productId != null) patch.productId = productId ? parseInt(String(productId), 10) : null;
    if (notes !== undefined) patch.notes = notes?.trim() || null;
    if (agreedPrice != null) patch.agreedPrice = String(agreedPrice);
    if (makingChargeType != null) patch.makingChargeType = makingChargeType === "percentage" ? "percentage" : "fixed";
    if (makingChargeValue != null) patch.makingChargeValue = String(makingChargeValue);
    if (netWeight != null) patch.netWeight = String(netWeight);
    if (grossWeight != null) patch.grossWeight = String(grossWeight);
    if (purity != null) patch.purity = String(purity);

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: "No valid fields to update" });
      return;
    }

    const [updated] = await db.update(customOrdersTable).set(patch).where(eq(customOrdersTable.id, id)).returning();
    res.json(await enrichOrder(updated));
  } catch (err) {
    logger.error({ err }, "Update custom order error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/custom-orders/:id/approve-rebill", requireManagement, async (req, res) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: "Invalid custom order ID" });
      return;
    }
    const [existing] = await db.select().from(customOrdersTable).where(eq(customOrdersTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Custom order not found" });
      return;
    }
    if (!canApproveRebill(existing)) {
      res.status(409).json({ error: "Order is not awaiting fulfilment review approval" });
      return;
    }
    const [updated] = await db
      .update(customOrdersTable)
      .set({ status: "ready_for_rebill" })
      .where(eq(customOrdersTable.id, id))
      .returning();
    res.json(await enrichOrder(updated));
  } catch (err) {
    logger.error({ err }, "Approve custom order rebill error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/custom-orders/:id", requireManagement, async (req, res) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: "Invalid custom order ID" });
      return;
    }
    const [existing] = await db.select().from(customOrdersTable).where(eq(customOrdersTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Custom order not found" });
      return;
    }
    if (existing.status === "fulfilled" && existing.saleId) {
      res.status(400).json({ error: "Cannot delete a fulfilled order linked to a sale" });
      return;
    }
    await db.delete(customOrdersTable).where(eq(customOrdersTable.id, id));
    res.status(204).send();
  } catch (err) {
    logger.error({ err }, "Delete custom order error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
