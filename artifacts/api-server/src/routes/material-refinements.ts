import { Router } from "express";
import {
  db,
  materialRefinementsTable,
  materialStockLotsTable,
  purchaseItemsTable,
  purchasesTable,
  usersTable,
} from "@workspace/db";
import { eq, desc, sql } from "drizzle-orm";
import { allocateMaterialLotCode, validateMetalPurity, type ProductMetal } from "@workspace/jewellery-items";
import { createPostgresBusinessRefCounterAdapter } from "../lib/businessRefCounter";
import { requireStaff } from "../middlewares/auth";
import { logger } from "../lib/logger";
import {
  canRefineLotStatus,
  deductLotWeight,
  isRefinableLotOrigin,
  readLotOriginal,
  readLotRemaining,
} from "../lib/materialLotHelpers";
import {
  computeWastageWeight,
  parseWeight3,
  roundWeight3,
  weightToDbString,
} from "../lib/weightMath";
import { insertAuditLog } from "../lib/auditLog";
import { insertMaterialLotMovement } from "../lib/materialLedger";

const router = Router();

async function nextRefinementNumber(tx: { execute: typeof db.execute }): Promise<string> {
  const result = await tx.execute(sql`SELECT nextval('refinement_number_seq') AS next_num`);
  const next = Number((result.rows[0] as { next_num?: string | number } | undefined)?.next_num ?? 1);
  return `REF-${String(next).padStart(5, "0")}`;
}

async function enrichRefinement(ref: typeof materialRefinementsTable.$inferSelect) {
  const [lot] = await db
    .select()
    .from(materialStockLotsTable)
    .where(eq(materialStockLotsTable.id, ref.materialLotId));
  const [resultingLot] = ref.resultingMaterialLotId
    ? await db
        .select()
        .from(materialStockLotsTable)
        .where(eq(materialStockLotsTable.id, ref.resultingMaterialLotId))
        .limit(1)
    : [undefined];
  const [purchase] = ref.purchaseId != null
    ? await db.select().from(purchasesTable).where(eq(purchasesTable.id, ref.purchaseId))
    : [];
  const [purchaseItem] = ref.purchaseItemId != null
    ? await db.select().from(purchaseItemsTable).where(eq(purchaseItemsTable.id, ref.purchaseItemId))
    : [];

  let processedByName: string | null = null;
  if (ref.processedBy) {
    const [user] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, ref.processedBy));
    processedByName = user?.name ?? null;
  }

  const isLegacy = ref.inputWeight == null && ref.resultingMaterialLotId == null;

  return {
    ...ref,
    refinement_number: ref.refinementNumber,
    material_lot_id: ref.materialLotId,
    purchase_id: ref.purchaseId,
    purchase_item_id: ref.purchaseItemId,
    processed_by: ref.processedBy,
    resulting_product_id: ref.resultingProductId,
    resulting_material_lot_id: ref.resultingMaterialLotId,
    input_weight: ref.inputWeight,
    output_weight: ref.outputWeight,
    wastage_weight: ref.wastageWeight,
    input_purity: ref.inputPurity,
    output_purity: ref.outputPurity,
    metal_type: ref.metalType,
    is_legacy: isLegacy,
    processedByName,
    created_at: ref.createdAt,
    material_lot: lot
      ? {
          id: lot.id,
          material_name: lot.materialName,
          item_type_key: lot.itemTypeKey,
          metal_type: lot.metalType,
          purity: lot.purity,
          net_weight: lot.netWeight,
          gross_weight: lot.grossWeight,
          pcs: lot.pcs,
          status: lot.status,
          cost_basis: lot.costBasis,
          lot_origin: lot.lotOrigin,
          remaining_net_weight: lot.remainingNetWeight,
          original_net_weight: lot.originalNetWeight,
        }
      : null,
    resulting_material_lot: resultingLot
      ? {
          id: resultingLot.id,
          material_name: resultingLot.materialName,
          purity: resultingLot.purity,
          net_weight: resultingLot.netWeight,
          remaining_net_weight: resultingLot.remainingNetWeight,
          status: resultingLot.status,
          lot_origin: resultingLot.lotOrigin,
        }
      : null,
    purchase: purchase
      ? {
          id: purchase.id,
          bill_number: purchase.billNumber,
          purchase_date: purchase.purchaseDate,
          supplier_name: purchase.supplierName,
          total_amount: purchase.totalAmount,
        }
      : null,
    purchase_item: purchaseItem
      ? {
          id: purchaseItem.id,
          line_total: purchaseItem.lineTotal,
          description: purchaseItem.description,
        }
      : null,
  };
}

router.get("/material-refinements", requireStaff, async (_req, res) => {
  try {
    const rows = await db.select().from(materialRefinementsTable).orderBy(desc(materialRefinementsTable.createdAt));
    const enriched = await Promise.all(rows.map(enrichRefinement));
    res.json(enriched);
  } catch (err) {
    logger.error({ err }, "List material refinements error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/material-refinements/:id", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const [ref] = await db.select().from(materialRefinementsTable).where(eq(materialRefinementsTable.id, id));
    if (!ref) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(await enrichRefinement(ref));
  } catch (err) {
    logger.error({ err }, "Get material refinement error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/material-refinements", requireStaff, async (req, res) => {
  try {
    const materialLotId = parseInt(String(req.body?.materialLotId ?? req.body?.material_lot_id ?? ""), 10);
    if (Number.isNaN(materialLotId)) {
      res.status(400).json({ error: "materialLotId is required" });
      return;
    }

    const inputWeight = parseWeight3(req.body?.inputWeight ?? req.body?.input_weight);
    const outputWeight = parseWeight3(req.body?.outputWeight ?? req.body?.output_weight);
    const outputPurityRaw = typeof req.body?.outputPurity === "string"
      ? req.body.outputPurity
      : typeof req.body?.output_purity === "string"
        ? req.body.output_purity
        : "";
    const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() || null : null;
    const processedBy = req.session.user?.id ?? null;

    if (inputWeight == null || inputWeight <= 0) {
      res.status(400).json({ error: "Input weight must be greater than zero" });
      return;
    }
    if (outputWeight == null || outputWeight <= 0) {
      res.status(400).json({ error: "Output weight must be greater than zero" });
      return;
    }
    if (outputWeight > inputWeight) {
      res.status(400).json({ error: "Output weight cannot exceed input weight" });
      return;
    }

    const wastageWeight = computeWastageWeight(inputWeight, outputWeight);
    if (wastageWeight < 0) {
      res.status(400).json({ error: "Wastage cannot be negative" });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT * FROM material_stock_lots WHERE id = ${materialLotId} FOR UPDATE`,
      );
      const lotRow = locked.rows[0] as {
        id: number;
        purchase_id: number | null;
        purchase_item_id: number | null;
        status: string;
        lot_origin: string;
        metal_type: string;
        purity: string | null;
        material_name: string;
        item_type_key: string | null;
        net_weight: string | null;
        remaining_net_weight: string | number | null;
        original_net_weight: string | number | null;
      } | undefined;

      if (!lotRow) {
        throw new Error("NOT_FOUND");
      }
      if (!isRefinableLotOrigin(lotRow.lot_origin)) {
        throw new Error("NOT_REFINABLE_ORIGIN");
      }
      if (!canRefineLotStatus(lotRow.status)) {
        throw new Error("LOT_NOT_AVAILABLE");
      }

      const remaining = readLotRemaining(lotRow);
      const original = readLotOriginal(lotRow);
      if (remaining <= 0) {
        throw new Error("NO_REMAINING_MATERIAL");
      }
      if (roundWeight3(inputWeight) > roundWeight3(remaining)) {
        throw new Error("INPUT_EXCEEDS_REMAINING");
      }

      const metal: ProductMetal = lotRow.metal_type === "silver" ? "silver" : "gold";
      const purityCheck = validateMetalPurity(metal, outputPurityRaw);
      if (!purityCheck.valid) {
        throw new Error(`INVALID_PURITY:${purityCheck.error ?? "Invalid purity for selected metal"}`);
      }
      const outputPurity = purityCheck.normalized ?? outputPurityRaw.trim();

      const refinementNumber = await nextRefinementNumber(tx);
      const inputPuritySnapshot = lotRow.purity?.trim() || null;

      const [created] = await tx.insert(materialRefinementsTable).values({
        refinementNumber,
        materialLotId: lotRow.id,
        purchaseId: lotRow.purchase_id ?? undefined,
        purchaseItemId: lotRow.purchase_item_id ?? undefined,
        processedBy,
        notes,
        inputWeight: weightToDbString(inputWeight),
        outputWeight: weightToDbString(outputWeight),
        wastageWeight: weightToDbString(wastageWeight),
        inputPurity: inputPuritySnapshot,
        outputPurity,
        metalType: metal,
      }).returning();

      const refCounter = createPostgresBusinessRefCounterAdapter(tx);
      let purchaseNumberForLot: string | null = null;
      if (lotRow.purchase_id != null) {
        const [linkedPurchase] = await tx
          .select({ purchaseNumber: purchasesTable.purchaseNumber })
          .from(purchasesTable)
          .where(eq(purchasesTable.id, lotRow.purchase_id))
          .limit(1);
        purchaseNumberForLot = linkedPurchase?.purchaseNumber ?? null;
      }
      const { lotCode } = await allocateMaterialLotCode(refCounter, {
        purchaseNumber: purchaseNumberForLot,
      });

      const [resultingLot] = await tx.insert(materialStockLotsTable).values({
        purchaseId: lotRow.purchase_id ?? undefined,
        purchaseItemId: lotRow.purchase_item_id ?? undefined,
        materialName: `Refined · ${refinementNumber}`,
        itemTypeKey: lotRow.item_type_key,
        metalType: metal,
        purity: outputPurity,
        netWeight: weightToDbString(outputWeight),
        grossWeight: null,
        pcs: 1,
        costBasis: null,
        lotOrigin: "refinement",
        lotCode,
        parentMaterialLotId: lotRow.id,
        sourceRefinementId: created.id,
        remainingNetWeight: weightToDbString(outputWeight),
        originalNetWeight: weightToDbString(outputWeight),
        status: "available",
      }).returning();

      await tx
        .update(materialRefinementsTable)
        .set({ resultingMaterialLotId: resultingLot.id })
        .where(eq(materialRefinementsTable.id, created.id));

      const { remaining: nextRemaining, status: nextStatus } = deductLotWeight(remaining, original, inputWeight);
      await tx
        .update(materialStockLotsTable)
        .set({
          remainingNetWeight: weightToDbString(nextRemaining),
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(materialStockLotsTable.id, lotRow.id));

      const sessionUser = req.session.user;
      await insertMaterialLotMovement(tx, {
        movementType: "refinement_input",
        entityType: "material_refinement",
        entityId: created.id,
        materialLotId: lotRow.id,
        weightDelta: -inputWeight,
        weightBefore: remaining,
        weightAfter: nextRemaining,
        reference: refinementNumber,
        userId: processedBy,
        userName: sessionUser?.name ?? null,
      });
      await insertMaterialLotMovement(tx, {
        movementType: "refinement_output",
        entityType: "material_refinement",
        entityId: created.id,
        materialLotId: resultingLot.id,
        weightDelta: outputWeight,
        weightBefore: 0,
        weightAfter: outputWeight,
        reference: refinementNumber,
        userId: processedBy,
        userName: sessionUser?.name ?? null,
      });
      await insertAuditLog(
        tx,
        processedBy,
        sessionUser?.name ?? null,
        "material_refinement_created",
        "material_refinement",
        created.id,
        {
          refinementNumber,
          materialLotId: lotRow.id,
          resultingMaterialLotId: resultingLot.id,
          inputWeight,
          outputWeight,
        },
      );

      const [updatedRefinement] = await tx
        .select()
        .from(materialRefinementsTable)
        .where(eq(materialRefinementsTable.id, created.id))
        .limit(1);

      const [updatedSourceLot] = await tx
        .select()
        .from(materialStockLotsTable)
        .where(eq(materialStockLotsTable.id, lotRow.id))
        .limit(1);

      return {
        refinement: updatedRefinement!,
        sourceLot: updatedSourceLot!,
        resultingMaterialLot: resultingLot,
      };
    });

    const enriched = await enrichRefinement(result.refinement);
    res.status(201).json({
      ...enriched,
      sourceLot: {
        id: result.sourceLot.id,
        status: result.sourceLot.status,
        remaining_net_weight: result.sourceLot.remainingNetWeight,
        net_weight: result.sourceLot.netWeight,
        purity: result.sourceLot.purity,
      },
      resultingMaterialLot: {
        id: result.resultingMaterialLot.id,
        lot_origin: result.resultingMaterialLot.lotOrigin,
        remaining_net_weight: result.resultingMaterialLot.remainingNetWeight,
        purity: result.resultingMaterialLot.purity,
        parent_material_lot_id: result.resultingMaterialLot.parentMaterialLotId,
        source_refinement_id: result.resultingMaterialLot.sourceRefinementId,
      },
    });
  } catch (err: any) {
    const msg = err?.message ?? "";
    if (msg === "NOT_FOUND") {
      res.status(404).json({ error: "Material lot not found" });
      return;
    }
    if (msg === "LOT_NOT_AVAILABLE") {
      res.status(400).json({ error: "Only available material lots can be sent for refine/rework" });
      return;
    }
    if (msg === "NOT_REFINABLE_ORIGIN") {
      res.status(400).json({ error: "Only purchase-origin material lots can be refined" });
      return;
    }
    if (msg === "NO_REMAINING_MATERIAL" || msg === "INPUT_EXCEEDS_REMAINING") {
      res.status(400).json({ error: "Input weight exceeds remaining material on this lot" });
      return;
    }
    if (msg.startsWith("INVALID_PURITY:")) {
      res.status(400).json({ error: msg.slice("INVALID_PURITY:".length) });
      return;
    }
    logger.error({ err }, "Create material refinement error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
