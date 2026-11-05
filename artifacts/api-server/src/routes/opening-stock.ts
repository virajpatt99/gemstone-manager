import { Router } from "express";
import { db, openingStockRecordsTable, productsTable } from "@workspace/db";
import { eq, desc, sql } from "drizzle-orm";
import { requireManagement, requireOwner } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { insertAuditLog } from "../lib/auditLog";
import { insertStockMovement } from "../lib/stockLedger";
import { statusFromQuantity } from "../lib/productHelpers";
import { nextOpeningStockReference } from "../lib/inventoryReferences";
import {
  hasMaterialOriginTraceability,
  productHasOpeningStockMovement,
  productHasStockMovements,
} from "../lib/inventoryEligibility";

const router = Router();

function requireReason(reason: unknown): string | null {
  const r = String(reason ?? "").trim();
  if (r.length < 3) return null;
  return r;
}

async function findByIdempotencyKey(
  idempotencyKey: string,
): Promise<typeof openingStockRecordsTable.$inferSelect | null> {
  const rows = await db.execute(sql`
    SELECT * FROM opening_stock_records
    WHERE metadata->>'idempotencyKey' = ${idempotencyKey}
    LIMIT 1
  `);
  return (rows.rows[0] as typeof openingStockRecordsTable.$inferSelect) ?? null;
}

async function enrichRecord(record: typeof openingStockRecordsTable.$inferSelect) {
  const [product] = await db.select().from(productsTable).where(eq(productsTable.id, record.productId)).limit(1);
  return {
    ...record,
    product_id: record.productId,
    effective_date: record.effectiveDate,
    created_by: record.createdBy,
    created_at: record.createdAt,
    product_name: product?.name ?? null,
    product_barcode: product?.barcode ?? null,
    weight_per_piece: product?.weight ?? null,
  };
}

router.get("/opening-stock", requireManagement, async (req, res) => {
  try {
    const eligible = req.query.eligible === "legacy";
    if (eligible) {
      const rows = await db.execute(sql`
        SELECT
          p.id,
          p.name,
          p.barcode,
          p.quantity,
          p.weight,
          p.metal_type,
          p.purity,
          p.origin_type,
          p.source_material_lot_id
        FROM products p
        WHERE p.quantity > 0
          AND NOT EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.product_id = p.id)
          AND p.source_material_lot_id IS NULL
          AND (p.origin_type IS NULL OR p.origin_type NOT IN ('material_lot', 'material_refinement', 'bill_only', 'custom_order'))
        ORDER BY p.id ASC
        LIMIT 500
      `);
      res.json({ rows: rows.rows });
      return;
    }

    const records = await db
      .select()
      .from(openingStockRecordsTable)
      .orderBy(desc(openingStockRecordsTable.createdAt))
      .limit(500);
    const enriched = await Promise.all(records.map(enrichRecord));
    res.json({ rows: enriched });
  } catch (err) {
    logger.error({ err }, "List opening stock error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/opening-stock", requireManagement, async (req, res) => {
  try {
    const { productId, quantity, effectiveDate, reason, idempotencyKey, expectedQuantity } = req.body;
    const pid = parseInt(String(productId), 10);
    const qty = parseInt(String(quantity), 10);
    const reasonText = requireReason(reason);
    const effDate = effectiveDate || new Date().toISOString().split("T")[0];
    const idemKey = idempotencyKey?.trim() || null;

    if (!Number.isFinite(pid) || pid <= 0) {
      res.status(400).json({ error: "Invalid product ID" });
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      res.status(400).json({ error: "Opening quantity must be a positive integer" });
      return;
    }
    if (!reasonText) {
      res.status(400).json({ error: "Reason is required (minimum 3 characters)" });
      return;
    }

    if (idemKey) {
      const existing = await findByIdempotencyKey(idemKey);
      if (existing) {
        res.status(200).json(await enrichRecord(existing));
        return;
      }
    }

    const sessionUser = req.session.user!;
    const result = await db.transaction(async (tx) => {
      if (idemKey) {
        const dup = await tx.execute(sql`
          SELECT id FROM opening_stock_records WHERE metadata->>'idempotencyKey' = ${idemKey} LIMIT 1
        `);
        if (dup.rows.length > 0) {
          const [rec] = await tx.select().from(openingStockRecordsTable).where(eq(openingStockRecordsTable.id, (dup.rows[0] as { id: number }).id));
          return rec!;
        }
      }

      const locked = await tx.execute(
        sql`SELECT id, quantity, weight, barcode, name, source_material_lot_id, origin_type, tracking_mode
            FROM products WHERE id = ${pid} FOR UPDATE`,
      );
      const product = locked.rows[0] as {
        id: number;
        quantity: number;
        weight: string;
        barcode: string | null;
        name: string;
        source_material_lot_id: number | null;
        origin_type: string | null;
        tracking_mode?: string | null;
      } | undefined;

      if (!product) throw new Error("NOT_FOUND");
      if (product.tracking_mode === "design") throw new Error("DESIGN_NOT_SELLABLE");
      if (hasMaterialOriginTraceability(product)) throw new Error("MATERIAL_ORIGIN");
      if (await productHasStockMovements(tx, pid)) throw new Error("HAS_MOVEMENTS");
      if (await productHasOpeningStockMovement(tx, pid)) throw new Error("HAS_OPENING");

      if (expectedQuantity != null && Number(expectedQuantity) !== product.quantity) {
        throw new Error("STALE_QUANTITY");
      }

      const beforeQty = product.quantity;
      const afterQty = beforeQty + qty;
      const weightPerPiece = parseFloat(String(product.weight));

      const reference = await nextOpeningStockReference(tx);
      const [record] = await tx.insert(openingStockRecordsTable).values({
        productId: pid,
        quantity: qty,
        effectiveDate: effDate,
        reason: reasonText,
        reference,
        createdBy: sessionUser.id,
        metadata: {
          idempotencyKey: idemKey,
          weightPerPiece,
          totalWeight: Math.round(weightPerPiece * afterQty * 1000) / 1000,
          openingQuantity: qty,
        },
      }).returning();

      await tx.execute(sql`
        UPDATE products
        SET quantity = ${afterQty},
            status = ${statusFromQuantity(afterQty)},
            original_stocked_quantity = GREATEST(original_stocked_quantity, 0) + ${qty},
            updated_at = NOW()
        WHERE id = ${pid}
      `);

      await insertStockMovement(tx, {
        movementType: "opening_stock",
        entityType: "opening_stock",
        entityId: record.id,
        productId: pid,
        quantityDelta: qty,
        quantityBefore: beforeQty,
        quantityAfter: afterQty,
        reference,
        userId: sessionUser.id,
        userName: sessionUser.name,
        reason: reasonText,
      });

      await insertAuditLog(tx, sessionUser.id, sessionUser.name, "opening_stock_created", "product", pid, {
        reference,
        productId: pid,
        barcode: product.barcode,
        quantity: qty,
        weightPerPiece,
        totalWeight: Math.round(weightPerPiece * qty * 1000) / 1000,
        effectiveDate: effDate,
        reason: reasonText,
        quantityBefore: beforeQty,
        quantityAfter: afterQty,
      });

      return record;
    });

    res.status(201).json(await enrichRecord(result));
  } catch (err) {
    if (err instanceof Error) {
      const map: Record<string, [number, string]> = {
        NOT_FOUND: [404, "Product not found"],
        DESIGN_NOT_SELLABLE: [400, "Change colour quantities on each variant, not the design"],
        MATERIAL_ORIGIN: [400, "Products created from material cannot receive opening stock"],
        HAS_MOVEMENTS: [400, "Product already has stock movement history"],
        HAS_OPENING: [400, "Opening stock has already been recorded for this product"],
        STALE_QUANTITY: [409, "Product quantity changed since preview. Refresh and try again."],
      };
      const hit = map[err.message];
      if (hit) {
        res.status(hit[0]).json({ error: hit[1] });
        return;
      }
    }
    logger.error({ err }, "Create opening stock error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/opening-stock/backfill/:productId", requireOwner, async (req, res) => {
  try {
    const pid = parseInt(req.params.productId as string, 10);
    const reasonText = requireReason(req.body?.reason);
    const idemKey = req.body?.idempotencyKey?.trim() || null;

    if (!Number.isFinite(pid) || pid <= 0) {
      res.status(400).json({ error: "Invalid product ID" });
      return;
    }
    if (!reasonText) {
      res.status(400).json({ error: "Reason is required (minimum 3 characters)" });
      return;
    }

    if (idemKey) {
      const existing = await findByIdempotencyKey(idemKey);
      if (existing) {
        res.status(200).json(await enrichRecord(existing));
        return;
      }
    }

    const sessionUser = req.session.user!;
    const result = await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT id, quantity, weight, barcode, name, source_material_lot_id, origin_type, tracking_mode
            FROM products WHERE id = ${pid} FOR UPDATE`,
      );
      const product = locked.rows[0] as {
        id: number;
        quantity: number;
        weight: string;
        barcode: string | null;
        name: string;
        source_material_lot_id: number | null;
        origin_type: string | null;
        tracking_mode?: string | null;
      } | undefined;

      if (!product) throw new Error("NOT_FOUND");
      if (product.tracking_mode === "design") throw new Error("DESIGN_NOT_SELLABLE");
      if (product.quantity <= 0) throw new Error("NO_QUANTITY");
      if (hasMaterialOriginTraceability(product)) throw new Error("MATERIAL_ORIGIN");
      if (await productHasStockMovements(tx, pid)) throw new Error("HAS_MOVEMENTS");
      if (await productHasOpeningStockMovement(tx, pid)) throw new Error("HAS_OPENING");

      const currentQty = product.quantity;
      const weightPerPiece = parseFloat(String(product.weight));
      const reference = await nextOpeningStockReference(tx);

      const [record] = await tx.insert(openingStockRecordsTable).values({
        productId: pid,
        quantity: currentQty,
        effectiveDate: new Date().toISOString().split("T")[0],
        reason: reasonText,
        reference,
        createdBy: sessionUser.id,
        metadata: {
          idempotencyKey: idemKey,
          backfill: true,
          weightPerPiece,
          totalWeight: Math.round(weightPerPiece * currentQty * 1000) / 1000,
        },
      }).returning();

      await insertStockMovement(tx, {
        movementType: "opening_stock",
        entityType: "opening_stock",
        entityId: record.id,
        productId: pid,
        quantityDelta: currentQty,
        quantityBefore: 0,
        quantityAfter: currentQty,
        reference,
        userId: sessionUser.id,
        userName: sessionUser.name,
        reason: reasonText,
        metadata: { backfill: true },
      });

      await insertAuditLog(tx, sessionUser.id, sessionUser.name, "opening_stock_backfilled", "product", pid, {
        reference,
        productId: pid,
        barcode: product.barcode,
        quantity: currentQty,
        weightPerPiece,
        reason: reasonText,
        quantityBefore: 0,
        quantityAfter: currentQty,
      });

      return record;
    });

    res.status(201).json(await enrichRecord(result));
  } catch (err) {
    if (err instanceof Error) {
      const map: Record<string, [number, string]> = {
        NOT_FOUND: [404, "Product not found"],
        DESIGN_NOT_SELLABLE: [400, "Change colour quantities on each variant, not the design"],
        NO_QUANTITY: [400, "Product has zero quantity — use Opening Stock instead"],
        MATERIAL_ORIGIN: [400, "Products created from material cannot be backfilled"],
        HAS_MOVEMENTS: [400, "Product already has stock movement history"],
        HAS_OPENING: [400, "Opening stock already recorded"],
      };
      const hit = map[err.message];
      if (hit) {
        res.status(hit[0]).json({ error: hit[1] });
        return;
      }
    }
    logger.error({ err }, "Backfill opening stock error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
