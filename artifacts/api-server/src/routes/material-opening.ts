import { Router } from "express";
import { db, materialOpeningRecordsTable, materialStockLotsTable } from "@workspace/db";
import { desc, eq, sql } from "drizzle-orm";
import { allocateMaterialLotCode, validateMetalPurity, type ProductMetal } from "@workspace/jewellery-items";
import { createPostgresBusinessRefCounterAdapter } from "../lib/businessRefCounter";
import { requireManagement } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { insertAuditLog } from "../lib/auditLog";
import { insertMaterialLotMovement } from "../lib/materialLedger";
import { nextMaterialOpeningReference } from "../lib/inventoryReferences";
import { roundWeight3, weightToDbString } from "../lib/weightMath";

const router = Router();

function requireReason(reason: unknown): string | null {
  const r = String(reason ?? "").trim();
  if (r.length < 3) return null;
  return r;
}

function resolveMetal(value: unknown): ProductMetal {
  return value === "silver" ? "silver" : "gold";
}

async function findByIdempotency(idempotencyKey: string) {
  const rows = await db.execute(sql`
    SELECT * FROM material_opening_records WHERE metadata->>'idempotencyKey' = ${idempotencyKey} LIMIT 1
  `);
  return (rows.rows[0] as typeof materialOpeningRecordsTable.$inferSelect) ?? null;
}

async function enrichRecord(record: typeof materialOpeningRecordsTable.$inferSelect) {
  const [lot] = await db
    .select()
    .from(materialStockLotsTable)
    .where(eq(materialStockLotsTable.id, record.materialLotId))
    .limit(1);
  return {
    ...record,
    material_lot_id: record.materialLotId,
    opening_weight: record.openingWeight,
    created_by: record.createdBy,
    created_at: record.createdAt,
    lot: lot
      ? {
          id: lot.id,
          material_name: lot.materialName,
          metal_type: lot.metalType,
          purity: lot.purity,
          lot_code: lot.lotCode,
          lot_origin: lot.lotOrigin,
          remaining_net_weight: lot.remainingNetWeight,
        }
      : null,
  };
}

router.get("/material-opening", requireManagement, async (_req, res) => {
  try {
    const records = await db
      .select()
      .from(materialOpeningRecordsTable)
      .orderBy(desc(materialOpeningRecordsTable.createdAt))
      .limit(500);
    const enriched = await Promise.all(records.map(enrichRecord));
    res.json({ rows: enriched });
  } catch (err) {
    logger.error({ err }, "List material opening error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/material-opening", requireManagement, async (req, res) => {
  try {
    const {
      materialName,
      metalType,
      purity,
      openingWeight,
      itemTypeKey,
      notes,
      reason,
      idempotencyKey,
    } = req.body;

    const reasonText = requireReason(reason);
    const weight = roundWeight3(parseFloat(String(openingWeight)));
    const idemKey = idempotencyKey?.trim() || null;
    const metal = resolveMetal(metalType);
    const name = String(materialName ?? "").trim() || "Opening Material";

    if (!Number.isFinite(weight) || weight <= 0) {
      res.status(400).json({ error: "Opening weight must be greater than zero" });
      return;
    }
    if (!purity?.trim()) {
      res.status(400).json({ error: "Purity is required" });
      return;
    }
    if (!reasonText) {
      res.status(400).json({ error: "Reason is required (minimum 3 characters)" });
      return;
    }

    const purityCheck = validateMetalPurity(metal, purity);
    if (!purityCheck.valid) {
      res.status(400).json({ error: purityCheck.error ?? "Invalid purity" });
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
      const reference = await nextMaterialOpeningReference(tx);
      const weightStr = weightToDbString(weight);
      const refCounter = createPostgresBusinessRefCounterAdapter(tx);
      const { lotCode } = await allocateMaterialLotCode(refCounter, { purchaseNumber: null });

      const [lot] = await tx.insert(materialStockLotsTable).values({
        purchaseId: null,
        purchaseItemId: null,
        materialName: name,
        itemTypeKey: itemTypeKey?.trim() || null,
        metalType: metal,
        purity: purityCheck.normalized ?? purity.trim(),
        netWeight: weightStr,
        pcs: 1,
        costBasis: null,
        lotOrigin: "opening",
        lotCode,
        remainingNetWeight: weightStr,
        originalNetWeight: weightStr,
        status: "available",
        notes: notes?.trim() || reasonText,
      }).returning();

      const [record] = await tx.insert(materialOpeningRecordsTable).values({
        materialLotId: lot.id,
        openingWeight: weightStr,
        reason: reasonText,
        reference,
        createdBy: sessionUser.id,
        metadata: { idempotencyKey: idemKey, materialName: name },
      }).returning();

      await insertMaterialLotMovement(tx, {
        movementType: "material_opening_stock",
        entityType: "material_opening",
        entityId: record.id,
        materialLotId: lot.id,
        weightDelta: weight,
        weightBefore: 0,
        weightAfter: weight,
        reference,
        userId: sessionUser.id,
        userName: sessionUser.name,
        reason: reasonText,
      });

      await insertAuditLog(tx, sessionUser.id, sessionUser.name, "material_opening_created", "material_lot", lot.id, {
        reference,
        materialLotId: lot.id,
        materialName: name,
        metalType: metal,
        purity: purityCheck.normalized,
        openingWeight: weight,
        reason: reasonText,
      });

      return record;
    });

    res.status(201).json(await enrichRecord(result));
  } catch (err) {
    logger.error({ err }, "Create material opening error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
