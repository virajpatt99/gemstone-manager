import { Router } from "express";
import {
  db,
  materialRefinementsTable,
  materialStockLotsTable,
  productsTable,
  purchaseItemsTable,
  purchasesTable,
} from "@workspace/db";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import {
  allocateProductDisplayCode,
  getJewelleryItemType,
  validateMetalPurity,
  type ProductMetal,
} from "@workspace/jewellery-items";
import { createPostgresBusinessRefCounterAdapter } from "../lib/businessRefCounter";
import { requireStaff } from "../middlewares/auth";
import { logger } from "../lib/logger";
import {
  canConsumeLotStatus,
  deductLotWeight,
  isConsumableLotOrigin,
  isPurchaseOriginLot,
  readLotOriginal,
  readLotRemaining,
} from "../lib/materialLotHelpers";
import {
  computeTotalMaterialConsumption,
  parseWeight3,
  weightToDbString,
} from "../lib/weightMath";
import { insertAuditLog } from "../lib/auditLog";
import { insertMaterialLotMovement } from "../lib/materialLedger";
import { insertStockMovement } from "../lib/stockLedger";
import {
  defaultBarcodeForId,
  parseQuantity,
  parseWeight,
  statusFromQuantity,
  withExtras,
} from "../lib/productHelpers";

const router = Router();

const PRODUCT_CATEGORIES = new Set(["chains", "earrings", "pendants", "rings", "bangles", "necklaces"]);
type ProductCategory = "chains" | "earrings" | "pendants" | "rings" | "bangles" | "necklaces";

function resolveProductMetal(value: unknown): ProductMetal {
  return value === "silver" ? "silver" : "gold";
}

function isLegacyRefinement(ref: typeof materialRefinementsTable.$inferSelect): boolean {
  return ref.inputWeight == null && ref.resultingMaterialLotId == null;
}

async function buildSourceRow(
  lot: typeof materialStockLotsTable.$inferSelect,
  refinement?: typeof materialRefinementsTable.$inferSelect,
) {
  const [purchase] = lot.purchaseId != null
    ? await db.select().from(purchasesTable).where(eq(purchasesTable.id, lot.purchaseId))
    : [];
  const [purchaseItem] = lot.purchaseItemId != null
    ? await db.select().from(purchaseItemsTable).where(eq(purchaseItemsTable.id, lot.purchaseItemId))
    : [];

  const remaining = readLotRemaining(lot);
  const original = readLotOriginal(lot);

  return {
    sourceType: refinement
      ? (isLegacyRefinement(refinement) ? "refinement" as const : "resulting_lot" as const)
      : lot.lotOrigin === "refinement"
        ? "resulting_lot" as const
        : "material_lot" as const,
    materialLotId: lot.id,
    refinementId: refinement?.id ?? lot.sourceRefinementId ?? null,
    refinementNumber: refinement?.refinementNumber ?? null,
    purchaseId: lot.purchaseId,
    purchaseItemId: lot.purchaseItemId,
    billNumber: purchase?.billNumber ?? null,
    purchaseDate: purchase?.purchaseDate ?? null,
    lineTotal: purchaseItem?.lineTotal ?? null,
    materialName: lot.materialName,
    itemTypeKey: lot.itemTypeKey,
    metalType: lot.metalType,
    purity: lot.purity,
    grossWeight: lot.grossWeight,
    netWeight: lot.netWeight,
    originalWeight: original,
    remainingWeight: remaining,
    pcs: lot.pcs,
    lotStatus: lot.status,
    lotOrigin: lot.lotOrigin,
    parentMaterialLotId: lot.parentMaterialLotId,
    availableMaterial: remaining,
  };
}

function matchesSourceSearch(row: Awaited<ReturnType<typeof buildSourceRow>>, q: string): boolean {
  const terms = [
    row.billNumber,
    row.materialName,
    row.metalType,
    row.purity,
    row.itemTypeKey,
    row.refinementNumber,
    String(row.materialLotId),
    String(row.purchaseId),
  ]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());
  return terms.some((t) => t.includes(q));
}

router.get("/material-finished-products/sources", requireStaff, async (req, res) => {
  try {
    const { q } = req.query as Record<string, string>;
    const sources: Awaited<ReturnType<typeof buildSourceRow>>[] = [];

    const eligibleStatuses = ["available", "partially_consumed"] as const;

    const purchaseLots = await db
      .select()
      .from(materialStockLotsTable)
      .where(
        and(
          eq(materialStockLotsTable.lotOrigin, "purchase"),
          inArray(materialStockLotsTable.status, [...eligibleStatuses]),
          gt(materialStockLotsTable.remainingNetWeight, "0"),
        ),
      )
      .orderBy(desc(materialStockLotsTable.createdAt));

    for (const lot of purchaseLots) {
      sources.push(await buildSourceRow(lot));
    }

    const resultingLots = await db
      .select()
      .from(materialStockLotsTable)
      .where(
        and(
          eq(materialStockLotsTable.lotOrigin, "refinement"),
          inArray(materialStockLotsTable.status, [...eligibleStatuses]),
          gt(materialStockLotsTable.remainingNetWeight, "0"),
        ),
      )
      .orderBy(desc(materialStockLotsTable.createdAt));

    const openingLots = await db
      .select()
      .from(materialStockLotsTable)
      .where(
        and(
          eq(materialStockLotsTable.lotOrigin, "opening"),
          inArray(materialStockLotsTable.status, [...eligibleStatuses]),
          gt(materialStockLotsTable.remainingNetWeight, "0"),
        ),
      )
      .orderBy(desc(materialStockLotsTable.createdAt));

    for (const lot of openingLots) {
      sources.push(await buildSourceRow(lot));
    }

    for (const lot of resultingLots) {
      let refinement: typeof materialRefinementsTable.$inferSelect | undefined;
      if (lot.sourceRefinementId) {
        [refinement] = await db
          .select()
          .from(materialRefinementsTable)
          .where(eq(materialRefinementsTable.id, lot.sourceRefinementId))
          .limit(1);
      }
      sources.push(await buildSourceRow(lot, refinement));
    }

    const legacyRefinements = await db
      .select({
        refinement: materialRefinementsTable,
        lot: materialStockLotsTable,
      })
      .from(materialRefinementsTable)
      .innerJoin(materialStockLotsTable, eq(materialRefinementsTable.materialLotId, materialStockLotsTable.id))
      .where(
        and(
          isNull(materialRefinementsTable.resultingMaterialLotId),
          isNull(materialRefinementsTable.inputWeight),
          eq(materialStockLotsTable.status, "processed"),
          gt(materialStockLotsTable.remainingNetWeight, "0"),
        ),
      )
      .orderBy(desc(materialRefinementsTable.createdAt));

    for (const { refinement, lot } of legacyRefinements) {
      sources.push(await buildSourceRow(lot, refinement));
    }

    let filtered = sources;
    const search = q?.trim().toLowerCase();
    if (search) {
      filtered = sources.filter((row) => matchesSourceSearch(row, search));
    }

    res.json(filtered);
  } catch (err) {
    logger.error({ err }, "List material finished product sources error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/material-finished-products", requireStaff, async (req, res) => {
  try {
    const materialLotIdRaw = req.body?.materialLotId ?? req.body?.material_lot_id;
    const refinementIdRaw = req.body?.refinementId ?? req.body?.refinement_id;
    const materialLotId = materialLotIdRaw != null ? parseInt(String(materialLotIdRaw), 10) : NaN;
    const refinementId = refinementIdRaw != null ? parseInt(String(refinementIdRaw), 10) : NaN;

    if (Number.isNaN(materialLotId) && Number.isNaN(refinementId)) {
      res.status(400).json({ error: "materialLotId or refinementId is required" });
      return;
    }

    const {
      name,
      category,
      weight,
      purity,
      quantity,
      notes,
      metal_type,
      gross_weight,
      making_charge,
      making_charge_type,
      item_type_key,
    } = req.body;

    const itemTypeKey = item_type_key?.trim() || null;
    if (itemTypeKey && !getJewelleryItemType(itemTypeKey)) {
      res.status(400).json({ error: "Unknown item type key" });
      return;
    }
    const master = getJewelleryItemType(itemTypeKey);
    const resolvedName = name?.trim() || master?.en || "";
    if (!resolvedName || !purity?.trim()) {
      res.status(400).json({ error: "Item type (or name) and purity are required" });
      return;
    }
    const categoryRaw = typeof category === "string" ? category.trim() : "";
    const resolvedCategory = categoryRaw || null;
    if (resolvedCategory && !PRODUCT_CATEGORIES.has(resolvedCategory)) {
      res.status(400).json({ error: "Invalid category" });
      return;
    }

    const weightPerPiece = parseWeight(weight);
    if (weightPerPiece == null || weightPerPiece <= 0) {
      res.status(400).json({ error: "Net weight must be greater than zero" });
      return;
    }
    const qty = parseQuantity(quantity, 1);
    if (qty < 1) {
      res.status(400).json({ error: "Quantity must be at least 1" });
      return;
    }
    const totalConsumption = computeTotalMaterialConsumption(weightPerPiece, qty);
    if (!Number.isFinite(totalConsumption) || totalConsumption <= 0) {
      res.status(400).json({ error: "Total material consumption must be greater than zero" });
      return;
    }
    const grossWeight = gross_weight != null ? parseWeight(gross_weight) : null;
    if (gross_weight != null && gross_weight !== "" && grossWeight == null) {
      res.status(400).json({ error: "Gross weight must be a non-negative number" });
      return;
    }

    const metal = resolveProductMetal(metal_type);
    const purityCheck = validateMetalPurity(metal, purity);
    if (!purityCheck.valid) {
      res.status(400).json({ error: purityCheck.error ?? "Invalid purity for selected metal" });
      return;
    }

    const result = await db.transaction(async (tx) => {
      let consumeLotId: number;
      let refinementRow: typeof materialRefinementsTable.$inferSelect | null = null;
      let purchaseItemId: number | undefined;
      let originType: "material_lot" | "material_refinement";

      type LockedLot = {
        id: number;
        purchase_id: number | null;
        purchase_item_id: number | null;
        status: string;
        lot_origin: string;
        source_refinement_id: number | null;
        remaining_net_weight: string | number | null;
        original_net_weight: string | number | null;
        net_weight: string | null;
      };

      if (!Number.isNaN(refinementId)) {
        const [ref] = await tx
          .select()
          .from(materialRefinementsTable)
          .where(eq(materialRefinementsTable.id, refinementId))
          .limit(1);
        if (!ref) throw new Error("REFINEMENT_NOT_FOUND");

        refinementRow = ref;
        if (isLegacyRefinement(ref)) {
          consumeLotId = ref.materialLotId;
          originType = "material_refinement";
        } else if (ref.resultingMaterialLotId) {
          consumeLotId = ref.resultingMaterialLotId;
          originType = "material_refinement";
        } else {
          throw new Error("REFINEMENT_NO_RESULTING_LOT");
        }
      } else {
        consumeLotId = materialLotId;
        originType = "material_lot";
      }

      const locked = await tx.execute(
        sql`SELECT id, purchase_id, purchase_item_id, status, lot_origin, source_refinement_id,
                   remaining_net_weight, original_net_weight, net_weight
            FROM material_stock_lots WHERE id = ${consumeLotId} FOR UPDATE`,
      );
      const lotLocked = locked.rows[0] as LockedLot | undefined;
      if (!lotLocked) throw new Error("LOT_NOT_FOUND");

      if (!canConsumeLotStatus(lotLocked.status)) {
        throw new Error("LOT_NOT_ELIGIBLE");
      }

      if (!refinementRow && lotLocked.source_refinement_id) {
        const [linkedRef] = await tx
          .select()
          .from(materialRefinementsTable)
          .where(eq(materialRefinementsTable.id, lotLocked.source_refinement_id))
          .limit(1);
        if (linkedRef) refinementRow = linkedRef;
      }

      if (!Number.isNaN(refinementId) && refinementRow && !isLegacyRefinement(refinementRow)) {
        if (lotLocked.lot_origin !== "refinement") throw new Error("LOT_NOT_ELIGIBLE");
      } else if (Number.isNaN(refinementId)) {
        if (!isConsumableLotOrigin(lotLocked.lot_origin)) {
          throw new Error("LOT_NOT_ELIGIBLE");
        }
        if (isPurchaseOriginLot(lotLocked.lot_origin) || lotLocked.lot_origin === "opening") {
          const [legacyOpen] = await tx
            .select()
            .from(materialRefinementsTable)
            .where(
              and(
                eq(materialRefinementsTable.materialLotId, lotLocked.id),
                isNull(materialRefinementsTable.resultingMaterialLotId),
                isNull(materialRefinementsTable.inputWeight),
              ),
            )
            .limit(1);
          if (legacyOpen) throw new Error("USE_REFINEMENT_SOURCE");
        }
      }

      const remaining = readLotRemaining(lotLocked);
      const original = readLotOriginal(lotLocked);
      if (totalConsumption > remaining) {
        throw new Error("INSUFFICIENT_MATERIAL");
      }

      purchaseItemId = lotLocked.purchase_item_id ?? undefined;

      const refCounter = createPostgresBusinessRefCounterAdapter(tx);
      const { displayCode } = await allocateProductDisplayCode(refCounter, {
        itemTypeKey,
        metalType: metal,
        legacyCategory: resolvedCategory,
      });

      const [product] = await tx.insert(productsTable).values({
        name: resolvedName,
        itemTypeKey,
        category: resolvedCategory as ProductCategory | null,
        displayCode,
        weight: String(weightPerPiece),
        purity: purityCheck.normalized ?? purity.trim(),
        quantity: qty,
        notes: notes?.trim() || null,
        metalType: metal,
        grossWeight: grossWeight != null ? String(grossWeight) : null,
        makingCharge: making_charge != null ? String(making_charge) : "0",
        makingChargeType: making_charge_type === "percentage" ? "percentage" : "fixed",
        status: statusFromQuantity(qty),
        sourceMaterialLotId: lotLocked.id,
        sourceRefinementId: refinementRow?.id ?? null,
        sourcePurchaseItemId: purchaseItemId,
        originType: refinementRow ? "material_refinement" : (lotLocked.lot_origin === "refinement" ? "material_refinement" : originType),
      }).returning();

      const assignedBarcode = defaultBarcodeForId(product.id);
      const [updatedProduct] = await tx
        .update(productsTable)
        .set({ barcode: assignedBarcode })
        .where(eq(productsTable.id, product.id))
        .returning();

      const { remaining: nextRemaining, status: nextStatus } = deductLotWeight(remaining, original, totalConsumption);
      await tx
        .update(materialStockLotsTable)
        .set({
          remainingNetWeight: weightToDbString(nextRemaining),
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(materialStockLotsTable.id, lotLocked.id));

      const sessionUser = req.session.user;
      const processedBy = sessionUser?.id ?? null;
      await insertMaterialLotMovement(tx, {
        movementType: "finished_product_consumption",
        entityType: "material_finished_product",
        entityId: product.id,
        materialLotId: lotLocked.id,
        weightDelta: -totalConsumption,
        weightBefore: remaining,
        weightAfter: nextRemaining,
        pcsDelta: qty,
        userId: processedBy,
        userName: sessionUser?.name ?? null,
      });
      await insertStockMovement(tx, {
        movementType: "purchase_restock",
        entityType: "material_finished_product",
        entityId: product.id,
        productId: product.id,
        quantityDelta: qty,
        quantityBefore: 0,
        quantityAfter: qty,
        userId: processedBy,
        userName: sessionUser?.name ?? null,
      });
      await insertAuditLog(
        tx,
        processedBy,
        sessionUser?.name ?? null,
        "material_finished_product_created",
        "product",
        product.id,
        {
          sourceMaterialLotId: lotLocked.id,
          quantity: qty,
          weightPerPiece,
          totalConsumption,
        },
      );

      if (refinementRow && refinementRow.resultingProductId == null) {
        await tx
          .update(materialRefinementsTable)
          .set({ resultingProductId: product.id })
          .where(eq(materialRefinementsTable.id, refinementRow.id));
      }

      return {
        product: updatedProduct,
        lotId: lotLocked.id,
        refinement: refinementRow,
        remainingNetWeight: nextRemaining,
        lotStatus: nextStatus,
        totalConsumption,
      };
    });

    const enriched = await withExtras({ ...result.product, images: [] });
    res.status(201).json({
      ...enriched,
      source_material_lot_id: result.lotId,
      source_refinement_id: result.refinement?.id ?? null,
      source_purchase_item_id: result.product.sourcePurchaseItemId,
      origin_type: result.refinement ? "material_refinement" : "material_lot",
      material_lot_status: result.lotStatus,
      remaining_net_weight: result.remainingNetWeight,
      total_material_consumption: result.totalConsumption,
    });
  } catch (err: any) {
    const msg = err?.message ?? "";
    if (msg === "REFINEMENT_NOT_FOUND") {
      res.status(404).json({ error: "Refinement not found" });
      return;
    }
    if (msg === "LOT_NOT_FOUND") {
      res.status(404).json({ error: "Material lot not found" });
      return;
    }
    if (msg === "LOT_NOT_ELIGIBLE" || msg === "REFINEMENT_NO_RESULTING_LOT") {
      res.status(400).json({ error: "Source material is not eligible for finished product creation" });
      return;
    }
    if (msg === "INSUFFICIENT_MATERIAL") {
      res.status(400).json({ error: "Total material consumption exceeds available material on this lot" });
      return;
    }
    if (msg === "USE_REFINEMENT_SOURCE") {
      res.status(400).json({ error: "This material was refined — select the refinement record as the source" });
      return;
    }
    logger.error({ err }, "Create material finished product error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
