import { Router } from "express";
import { db, productsTable, stockAdjustmentsTable } from "@workspace/db";
import { desc, eq, sql } from "drizzle-orm";
import { requireManagement } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { insertAuditLog } from "../lib/auditLog";
import { insertStockMovement } from "../lib/stockLedger";
import { statusFromQuantity } from "../lib/productHelpers";
import { nextStockAdjustmentReference } from "../lib/inventoryReferences";
import { productTracksInventoryStock } from "../lib/inventoryStock";

const router = Router();

function requireReason(reason: unknown): string | null {
  const r = String(reason ?? "").trim();
  if (r.length < 3) return null;
  return r;
}

async function findAdjustmentByIdempotency(idempotencyKey: string) {
  const rows = await db.execute(sql`
    SELECT * FROM stock_adjustments WHERE metadata->>'idempotencyKey' = ${idempotencyKey} LIMIT 1
  `);
  return (rows.rows[0] as typeof stockAdjustmentsTable.$inferSelect) ?? null;
}

async function enrichAdjustment(record: typeof stockAdjustmentsTable.$inferSelect) {
  const [product] = await db.select().from(productsTable).where(eq(productsTable.id, record.productId)).limit(1);
  return {
    ...record,
    product_id: record.productId,
    system_quantity: record.systemQuantity,
    physical_count: record.physicalCount,
    adjustment_delta: record.adjustmentDelta,
    quantity_after: record.quantityAfter,
    created_by: record.createdBy,
    created_at: record.createdAt,
    product_name: product?.name ?? null,
    product_barcode: product?.barcode ?? null,
  };
}

router.get("/stock-adjustments", requireManagement, async (_req, res) => {
  try {
    const records = await db
      .select()
      .from(stockAdjustmentsTable)
      .orderBy(desc(stockAdjustmentsTable.createdAt))
      .limit(500);
    const enriched = await Promise.all(records.map(enrichAdjustment));
    res.json({ rows: enriched });
  } catch (err) {
    logger.error({ err }, "List stock adjustments error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/stock-adjustments", requireManagement, async (req, res) => {
  try {
    const { productId, physicalCount, reason, idempotencyKey, expectedQuantity } = req.body;
    const pid = parseInt(String(productId), 10);
    const physical = parseInt(String(physicalCount), 10);
    const reasonText = requireReason(reason);
    const idemKey = idempotencyKey?.trim() || null;

    if (!Number.isFinite(pid) || pid <= 0) {
      res.status(400).json({ error: "Invalid product ID" });
      return;
    }
    if (!Number.isFinite(physical) || physical < 0) {
      res.status(400).json({ error: "Physical count must be a non-negative integer" });
      return;
    }
    if (!reasonText) {
      res.status(400).json({ error: "Reason is required (minimum 3 characters)" });
      return;
    }

    if (idemKey) {
      const existing = await findAdjustmentByIdempotency(idemKey);
      if (existing) {
        res.status(200).json(await enrichAdjustment(existing));
        return;
      }
    }

    const sessionUser = req.session.user!;
    const result = await db.transaction(async (tx) => {
      if (idemKey) {
        const dup = await tx.execute(sql`
          SELECT id FROM stock_adjustments WHERE metadata->>'idempotencyKey' = ${idemKey} LIMIT 1
        `);
        if (dup.rows.length > 0) {
          const [rec] = await tx
            .select()
            .from(stockAdjustmentsTable)
            .where(eq(stockAdjustmentsTable.id, (dup.rows[0] as { id: number }).id));
          return rec!;
        }
      }

      const locked = await tx.execute(
        sql`SELECT id, quantity, barcode, name, weight, origin_type, tracking_mode FROM products WHERE id = ${pid} FOR UPDATE`,
      );
      const product = locked.rows[0] as {
        id: number;
        quantity: number;
        barcode: string | null;
        name: string;
        weight: string;
        origin_type?: string | null;
        tracking_mode?: string | null;
      } | undefined;

      if (!product) throw new Error("NOT_FOUND");
      if (product.tracking_mode === "design") throw new Error("DESIGN_NOT_SELLABLE");
      if (!productTracksInventoryStock(product)) {
        throw new Error("NON_INVENTORY_PRODUCT");
      }

      const systemQty = product.quantity;
      if (expectedQuantity != null && Number(expectedQuantity) !== systemQty) {
        throw new Error("STALE_QUANTITY");
      }

      const delta = physical - systemQty;
      if (delta === 0) throw new Error("NO_CHANGE");

      const reference = await nextStockAdjustmentReference(tx);
      const [record] = await tx.insert(stockAdjustmentsTable).values({
        productId: pid,
        systemQuantity: systemQty,
        physicalCount: physical,
        adjustmentDelta: delta,
        quantityAfter: physical,
        reason: reasonText,
        reference,
        createdBy: sessionUser.id,
        metadata: { idempotencyKey: idemKey },
      }).returning();

      await tx.update(productsTable).set({
        quantity: physical,
        status: statusFromQuantity(physical),
      }).where(eq(productsTable.id, pid));

      await insertStockMovement(tx, {
        movementType: "manual_adjustment",
        entityType: "stock_adjustment",
        entityId: record.id,
        productId: pid,
        quantityDelta: delta,
        quantityBefore: systemQty,
        quantityAfter: physical,
        reference,
        userId: sessionUser.id,
        userName: sessionUser.name,
        reason: reasonText,
      });

      await insertAuditLog(tx, sessionUser.id, sessionUser.name, "stock_adjusted", "product", pid, {
        reference,
        productId: pid,
        barcode: product.barcode,
        systemQuantity: systemQty,
        physicalCount: physical,
        delta,
        quantityAfter: physical,
        reason: reasonText,
      });

      return record;
    });

    res.status(201).json(await enrichAdjustment(result));
  } catch (err) {
    if (err instanceof Error) {
      const map: Record<string, [number, string]> = {
        NOT_FOUND: [404, "Product not found"],
        NO_CHANGE: [400, "Physical count matches system quantity — no adjustment needed"],
        STALE_QUANTITY: [409, "Product quantity changed since preview. Refresh and try again."],
        NON_INVENTORY_PRODUCT: [400, "This product is not tracked as shop inventory"],
        DESIGN_NOT_SELLABLE: [400, "Change colour quantities on each variant, not the design"],
      };
      const hit = map[err.message];
      if (hit) {
        res.status(hit[0]).json({ error: hit[1] });
        return;
      }
    }
    logger.error({ err }, "Create stock adjustment error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
