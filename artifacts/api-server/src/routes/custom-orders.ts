import { Router } from "express";
import * as XLSX from "xlsx";
import { db, customOrdersTable, customersTable, salesTable } from "@workspace/db";
import { eq, desc, and, or, sql, ilike } from "drizzle-orm";
import { requireStaff, requireManagement, requireOwner } from "../middlewares/auth";
import { logger } from "../lib/logger";
import {
  canApproveRebill,
  canRejectRebill,
  canRevokeRebillApproval,
  canOwnerDeleteDraftCustomOrder,
  canOwnerEditDraftCustomOrder,
  canTransitionCustomOrderStatus,
  isBillableOpenCustomOrder,
  isCustomOrderLinkedToSale,
  isCustomOrderStatus,
  validateRetrospectiveSaleLink,
} from "../lib/customOrderRules";
import { insertAuditLog } from "../lib/auditLog";
import {
  parsePositiveIntId,
  resolveRetrospectiveLinkSaleItem,
} from "../lib/customOrderSaleLink";
import {
  customOrderExportFilename,
  customOrderExportSheetMatrix,
  parseCustomOrderExportPeriod,
} from "../lib/customOrderExcelExport";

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
    const { status, customerId, q, billableOnly } = req.query as Record<string, string>;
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
    if (billableOnly === "1" || billableOnly === "true") {
      conditions.push(sql`${customOrdersTable.saleId} IS NULL`);
      conditions.push(sql`${customOrdersTable.replacementSaleId} IS NULL`);
      conditions.push(
        sql`${customOrdersTable.status} IN ('requested', 'in_progress', 'ready', 'bill_draft')`,
      );
    }
    const search = String(q ?? "").trim();
    if (search) {
      const like = `%${search.replace(/[%_]/g, "\\$&")}%`;
      const asId = parseInt(search, 10);
      const searchConds = [
        ilike(customOrdersTable.description, like),
        ilike(customOrdersTable.category, like),
        sql`EXISTS (
          SELECT 1 FROM customers c
          WHERE c.id = ${customOrdersTable.customerId}
            AND (c.name ILIKE ${like} OR COALESCE(c.mobile, '') ILIKE ${like})
        )`,
      ];
      if (Number.isFinite(asId) && asId > 0) {
        searchConds.push(eq(customOrdersTable.id, asId));
      }
      conditions.push(or(...searchConds));
    }
    let query = db.select().from(customOrdersTable).$dynamic();
    if (conditions.length) query = query.where(and(...conditions));
    const rows = await query.orderBy(desc(customOrdersTable.createdAt));
    const enriched = await Promise.all(rows.map(enrichOrder));
    if (billableOnly === "1" || billableOnly === "true") {
      res.json(enriched.filter((row) => isBillableOpenCustomOrder(row)));
      return;
    }
    res.json(enriched);
  } catch (err) {
    logger.error({ err }, "List custom orders error");
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Excel export of custom orders (same staff auth as list). Must be before /:id. */
router.get("/custom-orders/export", requireStaff, async (req, res) => {
  try {
    const parsed = parseCustomOrderExportPeriod(req.query as Record<string, string>);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    let query = db.select().from(customOrdersTable).$dynamic();
    if (parsed.range) {
      // Filter by creation date in shop timezone (Asia/Kolkata), inclusive start / exclusive end.
      query = query.where(
        sql`(custom_orders.created_at AT TIME ZONE 'Asia/Kolkata')::date >= ${parsed.range.start}::date
            AND (custom_orders.created_at AT TIME ZONE 'Asia/Kolkata')::date < ${parsed.range.endExclusive}::date`,
      );
    }
    const rows = await query.orderBy(desc(customOrdersTable.createdAt));
    const enriched = await Promise.all(rows.map(enrichOrder));
    const matrix = customOrderExportSheetMatrix(enriched);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(matrix), "Custom Orders");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    const filename = customOrderExportFilename(parsed.fileLabel);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    logger.error({ err }, "Custom order Excel export error");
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

/**
 * Staff may create orders as part of New Sale → Customised / Add to Bill.
 * Dedicated Custom Orders "New" / recreate / field-edit remain owner-gated in the UI;
 * field PATCH still enforces owner-only for commercial fields.
 */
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

    const {
      status,
      saleId,
      productId,
      notes,
      agreedPrice,
      makingChargeType,
      makingChargeValue,
      netWeight,
      grossWeight,
      purity,
      description,
      category,
      metalType,
    } = req.body;

    const touchesOwnerDraftFields =
      notes !== undefined
      || agreedPrice != null
      || makingChargeType != null
      || makingChargeValue != null
      || netWeight != null
      || grossWeight != null
      || purity != null
      || description !== undefined
      || category !== undefined
      || metalType != null;
    // productId alone stays staff-allowed for Add-to-Bill / fulfilment photo bind.
    // Commercial/content fields are owner-only and only on unlinked drafts.
    if (touchesOwnerDraftFields) {
      if (req.session.user?.role !== "owner") {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      if (!canOwnerEditDraftCustomOrder(existing)) {
        res.status(409).json({
          error: isCustomOrderLinkedToSale(existing)
            ? "This order is linked to a bill or sale and cannot be edited"
            : "Only unlinked draft custom orders can be edited",
        });
        return;
      }
    }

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
    if (description !== undefined) {
      const d = String(description ?? "").trim();
      if (!d) {
        res.status(400).json({ error: "Description is required" });
        return;
      }
      patch.description = d;
    }
    if (category !== undefined) patch.category = category?.trim() || null;
    if (metalType != null) patch.metalType = metalType === "silver" ? "silver" : "gold";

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

/**
 * Explicit retrospective link: bill already exists, custom order recorded later.
 * Body: { saleId: number, saleItemId?: number, productId?: number }.
 * Multiple eligible orders may link to the same sale; each claims a distinct sale item.
 * Never fuzzy-matches on description/amount.
 */
router.post("/custom-orders/:id/link-sale", requireManagement, async (req, res) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    const saleId = parseInt(String(req.body?.saleId), 10);
    const requestedSaleItemId = parsePositiveIntId(req.body?.saleItemId ?? req.body?.sale_item_id);
    const requestedProductId = parsePositiveIntId(req.body?.productId ?? req.body?.product_id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: "Invalid custom order ID" });
      return;
    }
    if (!Number.isFinite(saleId) || saleId <= 0) {
      res.status(400).json({ error: "saleId is required" });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const orderLocked = await tx.execute(
        sql`SELECT id, customer_id, status, sale_id, replacement_sale_id, product_id
            FROM custom_orders WHERE id = ${id} FOR UPDATE`,
      );
      const orderRow = orderLocked.rows[0] as {
        id: number;
        customer_id: number;
        status: string;
        sale_id: number | null;
        replacement_sale_id: number | null;
        product_id: number | null;
      } | undefined;
      if (!orderRow) {
        return { error: "Custom order not found", status: 404 as const };
      }

      const saleLocked = await tx.execute(
        sql`SELECT id, customer_id, status, voided_at, sale_date FROM sales WHERE id = ${saleId} FOR UPDATE`,
      );
      const saleRow = saleLocked.rows[0] as {
        id: number;
        customer_id: number;
        status: string;
        voided_at: Date | string | null;
        sale_date: string;
      } | undefined;
      if (!saleRow) {
        return { error: "Sale not found", status: 404 as const };
      }

      const orderSnapshot = {
        id: orderRow.id,
        customerId: orderRow.customer_id,
        status: orderRow.status,
        saleId: orderRow.sale_id,
        replacementSaleId: orderRow.replacement_sale_id,
      };
      const linkErr = validateRetrospectiveSaleLink(
        orderSnapshot,
        {
          id: saleRow.id,
          customerId: saleRow.customer_id,
          status: saleRow.status,
          voidedAt: saleRow.voided_at,
        },
      );
      if (linkErr) {
        return { error: linkErr, status: 409 as const };
      }

      const itemsLocked = await tx.execute(sql`
        SELECT id, product_id, custom_order_id
        FROM sale_items
        WHERE sale_id = ${saleId}
        ORDER BY id ASC
        FOR UPDATE
      `);
      const saleItems = itemsLocked.rows.map((row) => {
        const r = row as {
          id: number;
          product_id: number;
          custom_order_id: number | null;
        };
        return {
          id: Number(r.id),
          productId: Number(r.product_id),
          customOrderId: r.custom_order_id != null ? Number(r.custom_order_id) : null,
        };
      });
      if (saleItems.length === 0) {
        return { error: "Sale has no line items to link", status: 409 as const };
      }

      const orderProductId =
        orderRow.product_id != null && Number.isFinite(Number(orderRow.product_id))
          ? Number(orderRow.product_id)
          : null;
      const itemBind = resolveRetrospectiveLinkSaleItem({
        requestedSaleItemId,
        requestedProductId,
        orderProductId,
        saleItems,
      });
      if ("error" in itemBind) {
        return { error: itemBind.error, status: 409 as const };
      }

      const fulfilDate = saleRow.sale_date || new Date().toISOString().split("T")[0];
      const linked = await tx.execute(sql`
        UPDATE custom_orders
        SET sale_id = ${saleId},
            product_id = COALESCE(product_id, ${itemBind.productId}),
            status = 'fulfilled',
            fulfilled_date = ${fulfilDate}::date,
            updated_at = now()
        WHERE id = ${id}
          AND sale_id IS NULL
          AND replacement_sale_id IS NULL
          AND status IN ('requested', 'in_progress', 'ready', 'bill_draft')
        RETURNING id
      `);
      if (linked.rows.length === 0) {
        return { error: "Custom order is no longer eligible for linking", status: 409 as const };
      }

      const itemLinked = await tx.execute(sql`
        UPDATE sale_items
        SET custom_order_id = ${id}
        WHERE id = ${itemBind.saleItemId}
          AND sale_id = ${saleId}
          AND custom_order_id IS NULL
        RETURNING id
      `);
      if (itemLinked.rows.length === 0) {
        throw new Error("SALE_ITEM_LINK_RACE");
      }
      return { ok: true as const };
    });

    if ("error" in result) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    const [fresh] = await db.select().from(customOrdersTable).where(eq(customOrdersTable.id, id));
    if (!fresh) {
      res.status(404).json({ error: "Custom order not found" });
      return;
    }
    res.json(await enrichOrder(fresh));
  } catch (err) {
    if (err instanceof Error && err.message === "SALE_ITEM_LINK_RACE") {
      res.status(409).json({ error: "Sale item is already linked to a custom order" });
      return;
    }
    logger.error({ err }, "Link custom order to sale error");
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Owner-only: staff/managers cannot bypass rebill approval. */
router.post("/custom-orders/:id/approve-rebill", requireOwner, async (req, res) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: "Invalid custom order ID" });
      return;
    }
    const sessionUser = req.session.user!;
    const updated = await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT id, status, sale_id, replacement_sale_id
            FROM custom_orders WHERE id = ${id} FOR UPDATE`,
      );
      const row = locked.rows[0] as
        | { id: number; status: string; sale_id: number | null; replacement_sale_id: number | null }
        | undefined;
      if (!row) return null;
      const existing = {
        status: row.status,
        saleId: row.sale_id,
        replacementSaleId: row.replacement_sale_id,
      };
      if (!canApproveRebill(existing)) {
        throw Object.assign(new Error("NOT_AWAITING_REBILL"), { status: 409 });
      }
      const [next] = await tx
        .update(customOrdersTable)
        .set({ status: "ready_for_rebill" })
        .where(
          and(
            eq(customOrdersTable.id, id),
            eq(customOrdersTable.status, "fulfilment_review"),
            sql`${customOrdersTable.replacementSaleId} IS NULL`,
          ),
        )
        .returning();
      if (!next) {
        throw Object.assign(new Error("NOT_AWAITING_REBILL"), { status: 409 });
      }
      await insertAuditLog(
        tx,
        sessionUser.id,
        sessionUser.name ?? null,
        "custom_order_rebill_approved",
        "custom_order",
        id,
        { previousStatus: existing.status, newStatus: "ready_for_rebill" },
      );
      return next;
    });
    if (!updated) {
      res.status(404).json({ error: "Custom order not found" });
      return;
    }
    res.json(await enrichOrder(updated));
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_AWAITING_REBILL") {
      res.status(409).json({ error: "Order is not awaiting fulfilment review approval" });
      return;
    }
    logger.error({ err }, "Approve custom order rebill error");
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Owner may revoke rebill approval before a replacement sale is created. */
router.post("/custom-orders/:id/revoke-rebill", requireOwner, async (req, res) => {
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
    if (!canRevokeRebillApproval(existing)) {
      res.status(409).json({
        error: existing.replacementSaleId != null
          ? "Cannot revoke after a replacement sale exists — void the replacement sale instead"
          : "Order is not in an approved-rebill state",
      });
      return;
    }
    const sessionUser = req.session.user!;
    const [updated] = await db
      .update(customOrdersTable)
      .set({ status: "fulfilment_review" })
      .where(eq(customOrdersTable.id, id))
      .returning();
    await insertAuditLog(
      db,
      sessionUser.id,
      sessionUser.name ?? null,
      "custom_order_rebill_revoked",
      "custom_order",
      id,
      { previousStatus: existing.status, newStatus: "fulfilment_review" },
    );
    res.json(await enrichOrder(updated));
  } catch (err) {
    logger.error({ err }, "Revoke custom order rebill error");
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Owner may record rejection while still in fulfilment_review (status stays; audited). */
router.post("/custom-orders/:id/reject-rebill", requireOwner, async (req, res) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: "Invalid custom order ID" });
      return;
    }
    const reason = String(req.body?.reason ?? "").trim();
    const [existing] = await db.select().from(customOrdersTable).where(eq(customOrdersTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Custom order not found" });
      return;
    }
    if (!canRejectRebill(existing)) {
      res.status(409).json({ error: "Order is not awaiting rebill approval" });
      return;
    }
    const sessionUser = req.session.user!;
    await insertAuditLog(
      db,
      sessionUser.id,
      sessionUser.name ?? null,
      "custom_order_rebill_rejected",
      "custom_order",
      id,
      {
        previousStatus: existing.status,
        newStatus: existing.status,
        decision: "rejected",
        reason: reason || null,
      },
    );
    // Remain fulfilment_review so owner can later approve; rejection is audit-only gate for staff.
    res.json(await enrichOrder(existing));
  } catch (err) {
    logger.error({ err }, "Reject custom order rebill error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/custom-orders/:id", requireOwner, async (req, res) => {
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
    if (!canOwnerDeleteDraftCustomOrder(existing)) {
      res.status(409).json({
        error: "Only unlinked draft custom orders can be removed. Linked bills and completed orders are preserved.",
      });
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
