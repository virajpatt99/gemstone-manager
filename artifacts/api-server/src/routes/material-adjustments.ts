import { Router } from "express";
import { db, materialAdjustmentsTable, materialStockLotsTable } from "@workspace/db";
import { desc, eq, sql } from "drizzle-orm";
import { requireManagement } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { insertAuditLog } from "../lib/auditLog";
import { insertMaterialLotMovement } from "../lib/materialLedger";
import { readLotOriginal, readLotRemaining } from "../lib/materialLotHelpers";
import { nextMaterialAdjustmentReference } from "../lib/inventoryReferences";
import { lotStatusFromRemaining, roundWeight3, weightToDbString } from "../lib/weightMath";

const router = Router();

function requireReason(reason: unknown): string | null {
  const r = String(reason ?? "").trim();
  if (r.length < 3) return null;
  return r;
}

const ADJUSTABLE_STATUSES = new Set(["available", "partially_consumed"]);

async function findByIdempotency(idempotencyKey: string) {
  const rows = await db.execute(sql`
    SELECT * FROM material_adjustments WHERE metadata->>'idempotencyKey' = ${idempotencyKey} LIMIT 1
  `);
  return (rows.rows[0] as typeof materialAdjustmentsTable.$inferSelect) ?? null;
}

async function enrichRecord(record: typeof materialAdjustmentsTable.$inferSelect) {
  const [lot] = await db
    .select()
    .from(materialStockLotsTable)
    .where(eq(materialStockLotsTable.id, record.materialLotId))
    .limit(1);
  return {
    ...record,
    material_lot_id: record.materialLotId,
    system_weight: record.systemWeight,
    physical_weight: record.physicalWeight,
    adjustment_delta: record.adjustmentDelta,
    remaining_after: record.remainingAfter,
    created_by: record.createdBy,
    created_at: record.createdAt,
    lot: lot
      ? {
          id: lot.id,
          material_name: lot.materialName,
          metal_type: lot.metalType,
          purity: lot.purity,
        }
      : null,
  };
}

router.get("/material-adjustments", requireManagement, async (_req, res) => {
  try {
    const records = await db
      .select()
      .from(materialAdjustmentsTable)
      .orderBy(desc(materialAdjustmentsTable.createdAt))
      .limit(500);
    const enriched = await Promise.all(records.map(enrichRecord));
    res.json({ rows: enriched });
  } catch (err) {
    logger.error({ err }, "List material adjustments error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/material-adjustments", requireManagement, async (req, res) => {
  try {
    const { materialLotId, physicalWeight, reason, idempotencyKey, expectedRemainingWeight } = req.body;
    const lotId = parseInt(String(materialLotId), 10);
    const physical = roundWeight3(parseFloat(String(physicalWeight)));
    const reasonText = requireReason(reason);
    const idemKey = idempotencyKey?.trim() || null;

    if (!Number.isFinite(lotId) || lotId <= 0) {
      res.status(400).json({ error: "Invalid material lot ID" });
      return;
    }
    if (!Number.isFinite(physical) || physical < 0) {
      res.status(400).json({ error: "Physical weight must be a non-negative number" });
      return;
    }
    if (!reasonText) {
      res.status(400).json({ error: "Reason is required (minimum 3 characters)" });
      return;
    }

    if (idemKey) {
      const existing = await findByIdempotency(idemKey);
      if (existing) {
        res.status(200).json(await enrichRecord(existing));
        return;
      }
    }

    const sessionUser = req.session.user!;
    const result = await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT * FROM material_stock_lots WHERE id = ${lotId} FOR UPDATE`,
      );
      const lotRow = locked.rows[0] as Record<string, unknown> | undefined;
      if (!lotRow) throw new Error("NOT_FOUND");

      const status = String(lotRow.status ?? "");
      if (!ADJUSTABLE_STATUSES.has(status)) throw new Error("LOT_NOT_ADJUSTABLE");

      const systemWeight = readLotRemaining(lotRow);
      const original = readLotOriginal(lotRow);

      if (expectedRemainingWeight != null && roundWeight3(parseFloat(String(expectedRemainingWeight))) !== systemWeight) {
        throw new Error("STALE_WEIGHT");
      }

      const delta = roundWeight3(physical - systemWeight);
      if (delta === 0) throw new Error("NO_CHANGE");

      const reference = await nextMaterialAdjustmentReference(tx);
      const nextStatus = lotStatusFromRemaining(physical, original);

      const [record] = await tx.insert(materialAdjustmentsTable).values({
        materialLotId: lotId,
        systemWeight: weightToDbString(systemWeight),
        physicalWeight: weightToDbString(physical),
        adjustmentDelta: weightToDbString(delta),
        remainingAfter: weightToDbString(physical),
        reason: reasonText,
        reference,
        createdBy: sessionUser.id,
        metadata: { idempotencyKey: idemKey },
      }).returning();

      await tx.update(materialStockLotsTable).set({
        remainingNetWeight: weightToDbString(physical),
        status: nextStatus,
        updatedAt: new Date(),
      }).where(eq(materialStockLotsTable.id, lotId));

      await insertMaterialLotMovement(tx, {
        movementType: "material_adjustment",
        entityType: "material_adjustment",
        entityId: record.id,
        materialLotId: lotId,
        weightDelta: delta,
        weightBefore: systemWeight,
        weightAfter: physical,
        reference,
        userId: sessionUser.id,
        userName: sessionUser.name,
        reason: reasonText,
      });

      await insertAuditLog(tx, sessionUser.id, sessionUser.name, "material_adjusted", "material_lot", lotId, {
        reference,
        materialLotId: lotId,
        systemWeight,
        physicalWeight: physical,
        delta,
        remainingAfter: physical,
        reason: reasonText,
      });

      return record;
    });

    res.status(201).json(await enrichRecord(result));
  } catch (err) {
    if (err instanceof Error) {
      const map: Record<string, [number, string]> = {
        NOT_FOUND: [404, "Material lot not found"],
        LOT_NOT_ADJUSTABLE: [400, "Material lot cannot be adjusted in its current status"],
        NO_CHANGE: [400, "Physical weight matches system weight — no adjustment needed"],
        STALE_WEIGHT: [409, "Material weight changed since preview. Refresh and try again."],
      };
      const hit = map[err.message];
      if (hit) {
        res.status(hit[0]).json({ error: hit[1] });
        return;
      }
    }
    logger.error({ err }, "Create material adjustment error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
