import { Router } from "express";
import {
  db,
  materialStockLotsTable,
  materialRefinementsTable,
  productsTable,
  purchasesTable,
  purchaseItemsTable,
} from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { requireStaff } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { readLotOriginal, readLotRemaining } from "../lib/materialLotHelpers";

const router = Router();

async function lotProductsFromLot(lotId: number) {
  const rows = await db
    .select({
      id: productsTable.id,
      name: productsTable.name,
      barcode: productsTable.barcode,
      displayCode: productsTable.displayCode,
      weight: productsTable.weight,
      quantity: productsTable.quantity,
      sourceRefinementId: productsTable.sourceRefinementId,
    })
    .from(productsTable)
    .where(eq(productsTable.sourceMaterialLotId, lotId))
    .orderBy(desc(productsTable.createdAt));
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    barcode: p.barcode,
    display_code: p.displayCode,
    weight: p.weight,
    quantity: p.quantity,
    source_refinement_id: p.sourceRefinementId,
  }));
}

async function enrichLot(lot: typeof materialStockLotsTable.$inferSelect) {
  const [purchase] = lot.purchaseId
    ? await db.select().from(purchasesTable).where(eq(purchasesTable.id, lot.purchaseId))
    : [undefined];
  const [purchaseItem] = lot.purchaseItemId
    ? await db.select().from(purchaseItemsTable).where(eq(purchaseItemsTable.id, lot.purchaseItemId))
    : [undefined];
  const refinements = await db
    .select()
    .from(materialRefinementsTable)
    .where(eq(materialRefinementsTable.materialLotId, lot.id))
    .orderBy(desc(materialRefinementsTable.createdAt));

  let parentLot: typeof materialStockLotsTable.$inferSelect | undefined;
  if (lot.parentMaterialLotId) {
    [parentLot] = await db
      .select()
      .from(materialStockLotsTable)
      .where(eq(materialStockLotsTable.id, lot.parentMaterialLotId))
      .limit(1);
  }

  const resultingLots = await db
    .select()
    .from(materialStockLotsTable)
    .where(eq(materialStockLotsTable.parentMaterialLotId, lot.id))
    .orderBy(desc(materialStockLotsTable.createdAt));

  const productsFromLot = await lotProductsFromLot(lot.id);
  const remaining = readLotRemaining(lot);
  const original = readLotOriginal(lot);

  return {
    ...lot,
    purchase_id: lot.purchaseId,
    purchase_item_id: lot.purchaseItemId,
    material_name: lot.materialName,
    item_type_key: lot.itemTypeKey,
    metal_type: lot.metalType,
    gross_weight: lot.grossWeight,
    net_weight: lot.netWeight,
    cost_basis: lot.costBasis,
    lot_origin: lot.lotOrigin,
    parent_material_lot_id: lot.parentMaterialLotId,
    source_refinement_id: lot.sourceRefinementId,
    remaining_net_weight: lot.remainingNetWeight ?? remaining,
    original_net_weight: lot.originalNetWeight ?? original,
    supplier_name: purchase?.supplierName ?? null,
    supplier_mobile: purchase?.supplierMobile ?? null,
    purchase_date: purchase?.purchaseDate ?? null,
    bill_number: purchase?.billNumber ?? null,
    purchase_number: purchase?.purchaseNumber ?? null,
    lot_code: lot.lotCode,
    purchase_total: purchase?.totalAmount ?? null,
    line_total: purchaseItem?.lineTotal ?? null,
    purchase_item_description: purchaseItem?.description ?? null,
    parent_lot: parentLot
      ? {
          id: parentLot.id,
          material_name: parentLot.materialName,
          net_weight: parentLot.netWeight,
          purity: parentLot.purity,
          status: parentLot.status,
        }
      : null,
    resulting_material_lots: resultingLots.map((rl) => ({
      id: rl.id,
      material_name: rl.materialName,
      purity: rl.purity,
      net_weight: rl.netWeight,
      remaining_net_weight: rl.remainingNetWeight,
      status: rl.status,
      source_refinement_id: rl.sourceRefinementId,
    })),
    refinements: refinements.map((r) => ({
      id: r.id,
      refinement_number: r.refinementNumber,
      processed_by: r.processedBy,
      created_at: r.createdAt,
      notes: r.notes,
      input_weight: r.inputWeight,
      output_weight: r.outputWeight,
      wastage_weight: r.wastageWeight,
      input_purity: r.inputPurity,
      output_purity: r.outputPurity,
      resulting_material_lot_id: r.resultingMaterialLotId,
      resulting_product_id: r.resultingProductId,
      is_legacy: r.inputWeight == null && r.resultingMaterialLotId == null,
    })),
    resulting_product_id: refinements.find((r) => r.resultingProductId)?.resultingProductId ?? null,
    products_from_lot: productsFromLot,
    source_product_id: productsFromLot[0]?.id ?? null,
  };
}

function matchesSearch(lot: Awaited<ReturnType<typeof enrichLot>>, q: string): boolean {
  const terms = [
    lot.lot_code,
    lot.purchase_number,
    lot.bill_number,
    lot.material_name,
    lot.supplier_name,
    lot.metal_type,
    lot.purity,
    lot.item_type_key,
    String(lot.purchase_id),
    String(lot.id),
  ]
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());
  return terms.some((t) => t.includes(q));
}

router.get("/material-stock", requireStaff, async (req, res) => {
  try {
    const { metal, purity, status, q } = req.query as Record<string, string>;
    let query = db.select().from(materialStockLotsTable).$dynamic();
    const conditions = [];
    if (metal === "gold" || metal === "silver") {
      conditions.push(eq(materialStockLotsTable.metalType, metal));
    }
    if (purity?.trim()) {
      conditions.push(eq(materialStockLotsTable.purity, purity.trim()));
    }
    if (status?.trim()) {
      conditions.push(eq(materialStockLotsTable.status, status.trim()));
    }
    if (conditions.length) query = query.where(and(...conditions));

    const lots = await query.orderBy(desc(materialStockLotsTable.createdAt));
    let enriched = await Promise.all(lots.map(enrichLot));

    const search = q?.trim().toLowerCase();
    if (search) {
      enriched = enriched.filter((lot) => matchesSearch(lot, search));
    }

    res.json(enriched);
  } catch (err) {
    logger.error({ err }, "List material stock error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/material-stock/:id", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const [lot] = await db.select().from(materialStockLotsTable).where(eq(materialStockLotsTable.id, id));
    if (!lot) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(await enrichLot(lot));
  } catch (err) {
    logger.error({ err }, "Get material stock error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
