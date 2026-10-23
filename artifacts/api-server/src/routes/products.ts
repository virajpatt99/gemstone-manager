import { Router } from "express";
import { db, productsTable, productImagesTable, saleItemsTable, salesTable, stockMovementsTable } from "@workspace/db";
import { eq, ilike, and, or, desc, inArray, sql } from "drizzle-orm";
import {
  allocateProductDisplayCode,
  getJewelleryItemType,
  searchItemTypeKeys,
  validateMetalPurity,
  isInventoryCatalogProduct,
  type ProductMetal,
} from "@workspace/jewellery-items";
import { createPostgresBusinessRefCounterAdapter } from "../lib/businessRefCounter";
import { requireStaff, requireManagement } from "../middlewares/auth";
import { logger } from "../lib/logger";
import {
  defaultBarcodeForId,
  ensureUniqueBarcode,
  normalizeBarcode,
  parseQuantity,
  parseWeight,
  statusFromQuantity,
  withExtras,
  invalidateVirtualDisplayCodeCache,
} from "../lib/productHelpers";
import {
  applyProductQuantityChange,
  parseNonNegativeIntegerQuantity,
} from "../lib/productQuantityEdit";
import { quantityEditBlockedReason } from "../lib/inventoryEligibility";
import { huidPieceQuantityError, normalizeHuid, validateHuidInput } from "../lib/huid";
import { validateProductBoundImageUrl } from "../lib/productImageBinding";

const router = Router();

function resolveProductMetal(value: unknown): ProductMetal {
  return value === "silver" ? "silver" : "gold";
}

async function assertHuidAvailable(
  tx: { execute: typeof db.execute },
  huid: string,
  exceptId?: number,
): Promise<void> {
  const rows = exceptId == null
    ? await tx.execute(sql`SELECT id FROM products WHERE upper(btrim(huid)) = ${huid} LIMIT 1`)
    : await tx.execute(sql`SELECT id FROM products WHERE upper(btrim(huid)) = ${huid} AND id <> ${exceptId} LIMIT 1`);
  if (rows.rows.length > 0) {
    throw new Error("HUID_TAKEN");
  }
}

function validateAndNormalizePurity(
  metal: ProductMetal,
  purity: string,
): { ok: true; normalized: string } | { ok: false; error: string } {
  const result = validateMetalPurity(metal, purity);
  if (!result.valid) {
    return { ok: false, error: result.error ?? "Invalid purity for selected metal" };
  }
  return { ok: true, normalized: result.normalized ?? purity.trim() };
}

router.get("/products", requireStaff, async (req, res) => {
  try {
    const { category, search } = req.query as Record<string, string>;
    let query = db.select().from(productsTable).$dynamic();
    const conditions = [];
    if (category) conditions.push(eq(productsTable.category, category as any));
    if (search) {
      const term = search.trim();
      const typeKeys = searchItemTypeKeys(term);
      const searchConds = [
        ilike(productsTable.name, `%${term}%`),
        eq(productsTable.barcode, term),
        ilike(productsTable.huid, `%${term}%`),
        ilike(productsTable.displayCode, `%${term}%`),
        eq(productsTable.displayCode, term),
      ];
      if (typeKeys.length > 0) {
        searchConds.push(inArray(productsTable.itemTypeKey, typeKeys));
      }
      conditions.push(or(...searchConds));
    }
    if (conditions.length) query = query.where(and(...conditions));
    const products = await query.orderBy(productsTable.createdAt);
    const catalogOnly = req.query.catalog !== "all";
    const withImages = await Promise.all(
      products
        .filter((p) => !catalogOnly || isInventoryCatalogProduct(p))
        .map(async (p) => {
        const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, p.id));
        return withExtras({ ...p, images });
      }),
    );
    res.json(withImages);
  } catch (err) {
    logger.error({ err }, "List products error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/products", requireStaff, async (req, res) => {
  try {
    const {
      name, category, weight, purity, quantity, notes,
      metal_type, gross_weight, making_charge, making_charge_type, barcode,
      item_type_key,
      origin_type,
      huid,
    } = req.body;

    const originType = origin_type === "bill_only" || origin_type === "custom_order" ? origin_type : null;

    const itemTypeKey = item_type_key?.trim() || null;
    if (itemTypeKey && !getJewelleryItemType(itemTypeKey)) {
      res.status(400).json({ error: "Unknown item type key" });
      return;
    }
    const master = getJewelleryItemType(itemTypeKey);
    const resolvedName = name?.trim() || master?.en || "";
    if (!resolvedName || !category || !purity?.trim()) {
      res.status(400).json({ error: "Name, category, and purity are required" });
      return;
    }
    const netWeight = parseWeight(weight);
    if (netWeight == null || netWeight <= 0) {
      res.status(400).json({ error: "Net weight must be greater than zero" });
      return;
    }
    const huidErr = validateHuidInput(huid);
    if (huidErr) {
      res.status(400).json({ error: huidErr });
      return;
    }
    const normalizedHuid = normalizeHuid(huid);
    const requestedQty = quantity !== undefined && quantity !== null && quantity !== ""
      ? parseQuantity(quantity, 0)
      : 0;
    if (originType === "bill_only") {
      if (requestedQty !== 1) {
        res.status(400).json({ error: "Bill-only lines must have quantity 1." });
        return;
      }
    } else if (normalizedHuid) {
      const pieceErr = huidPieceQuantityError(normalizedHuid, requestedQty === 0 ? 1 : requestedQty);
      if (pieceErr) {
        res.status(400).json({ error: pieceErr });
        return;
      }
    } else if (requestedQty > 0) {
      res.status(400).json({ error: "Use Opening Stock to add inventory." });
      return;
    }
    const qty = originType === "bill_only" ? 1 : 0;
    const grossWeight = gross_weight != null ? parseWeight(gross_weight) : null;
    if (gross_weight != null && gross_weight !== "" && grossWeight == null) {
      res.status(400).json({ error: "Gross weight must be a non-negative number" });
      return;
    }

    const metal = resolveProductMetal(metal_type);
    const purityCheck = validateAndNormalizePurity(metal, purity);
    if (!purityCheck.ok) {
      res.status(400).json({ error: purityCheck.error });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const refCounter = createPostgresBusinessRefCounterAdapter(tx);
      const { displayCode } = await allocateProductDisplayCode(refCounter, {
        itemTypeKey,
        metalType: metal,
        legacyCategory: category,
      });

      if (normalizedHuid) await assertHuidAvailable(tx, normalizedHuid);
      const [product] = await tx.insert(productsTable).values({
        name: resolvedName,
        itemTypeKey,
        category,
        displayCode,
        weight: String(netWeight),
        purity: purityCheck.normalized,
        quantity: qty,
        notes: notes?.trim() || null,
        metalType: metal,
        grossWeight: grossWeight != null ? String(grossWeight) : null,
        makingCharge: making_charge != null ? String(making_charge) : "0",
        makingChargeType: making_charge_type === "percentage" ? "percentage" : "fixed",
        originType,
        status: originType === "bill_only" ? "bill_only" : statusFromQuantity(qty),
        huid: normalizedHuid,
      }).returning();

      let assignedBarcode = normalizeBarcode(barcode ?? "");
      if (assignedBarcode) {
        const taken = await tx.select({ id: productsTable.id })
          .from(productsTable)
          .where(eq(productsTable.barcode, assignedBarcode))
          .limit(1);
        if (taken.length) throw new Error(`Barcode "${assignedBarcode}" is already assigned`);
      } else {
        assignedBarcode = defaultBarcodeForId(product.id);
      }

      const [withBarcode] = await tx
        .update(productsTable)
        .set({ barcode: assignedBarcode })
        .where(eq(productsTable.id, product.id))
        .returning();
      if (normalizedHuid && originType == null) {
        const sessionUser = req.session.user!;
        if (sessionUser.role !== "owner" && sessionUser.role !== "manager") {
          throw new Error("HUID_STOCK_ROLE");
        }
        await applyProductQuantityChange(tx, {
          productId: product.id,
          newQuantity: 1,
          expectedQuantity: 0,
          user: sessionUser,
          reason: "HUID piece added as one item",
        });
        const [stocked] = await tx.select().from(productsTable).where(eq(productsTable.id, product.id));
        return stocked;
      }
      return withBarcode;
    });

    invalidateVirtualDisplayCodeCache();
    res.status(201).json(await withExtras({ ...updated, images: [] }));
  } catch (err) {
    logger.error({ err }, "Create product error");
    const message = err instanceof Error ? err.message : "Internal server error";
    if (message === "HUID_TAKEN") {
      res.status(409).json({ error: "This HUID is already assigned to another piece" });
      return;
    }
    if (message === "HUID_STOCK_ROLE") {
      res.status(403).json({ error: "Only managers and owners can add a HUID piece to stock" });
      return;
    }
    if (message.includes("Barcode")) {
      res.status(409).json({ error: message });
      return;
    }
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/products/barcode/:code", requireStaff, async (req, res) => {
  try {
    const code = normalizeBarcode(req.params.code as string);
    if (!code) {
      res.status(400).json({ error: "Barcode is required" });
      return;
    }
    let [product] = await db.select().from(productsTable).where(eq(productsTable.barcode, code)).limit(1);
    if (!product) {
      [product] = await db.select().from(productsTable).where(eq(productsTable.displayCode, code)).limit(1);
    }
    if (!product) {
      res.status(404).json({ error: "Product not found" });
      return;
    }
    if (!isInventoryCatalogProduct(product)) {
      res.status(404).json({ error: "Product not found" });
      return;
    }
    const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, product.id));
    res.json(await withExtras({ ...product, images }));
  } catch (err) {
    logger.error({ err }, "Barcode lookup error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/products/:id/sales", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const rows = await db
      .select({
        saleId: salesTable.id,
        saleDate: salesTable.saleDate,
        totalAmount: salesTable.totalAmount,
        status: salesTable.status,
        pcs: saleItemsTable.pcs,
        lineTotal: saleItemsTable.lineTotal,
      })
      .from(saleItemsTable)
      .innerJoin(salesTable, eq(saleItemsTable.saleId, salesTable.id))
      .where(eq(saleItemsTable.productId, id))
      .orderBy(desc(salesTable.createdAt));
    res.json(rows);
  } catch (err) {
    logger.error({ err }, "Product sales history error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/products/:id", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const [product] = await db.select().from(productsTable).where(eq(productsTable.id, id));
    if (!product) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, id));
    res.json(await withExtras({ ...product, images }));
  } catch (err) {
    logger.error({ err }, "Get product error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/products/:id/assign-barcode", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const [product] = await db.select().from(productsTable).where(eq(productsTable.id, id));
    if (!product) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (product.barcode) {
      const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, id));
      res.json(await withExtras({ ...product, images }));
      return;
    }
    const assigned = defaultBarcodeForId(id);
    await ensureUniqueBarcode(assigned, id);
    const [updated] = await db.update(productsTable)
      .set({ barcode: assigned })
      .where(eq(productsTable.id, id))
      .returning();
    const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, id));
    res.json(await withExtras({ ...updated, images }));
  } catch (err) {
    logger.error({ err }, "Assign barcode error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/products/:id", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const {
      name, category, weight, purity, quantity, notes,
      metal_type, gross_weight, making_charge, making_charge_type, status, barcode, huid,
      item_type_key, expectedQuantity,
    } = req.body;

    const [existing] = await db.select().from(productsTable).where(eq(productsTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const updateData: Partial<typeof productsTable.$inferInsert> = {};

    if (name !== undefined) updateData.name = String(name).trim();
    if (item_type_key !== undefined) {
      const key = item_type_key?.trim() || null;
      if (key && !getJewelleryItemType(key)) {
        res.status(400).json({ error: "Unknown item type key" });
        return;
      }
      updateData.itemTypeKey = key;
    }
    if (category !== undefined) updateData.category = category;
    if (notes !== undefined) updateData.notes = notes?.trim() || null;

    const nextMetal = metal_type !== undefined
      ? resolveProductMetal(metal_type)
      : resolveProductMetal(existing.metalType);
    const nextPurityRaw = purity !== undefined ? String(purity).trim() : existing.purity;
    if (purity !== undefined || metal_type !== undefined) {
      const purityCheck = validateAndNormalizePurity(nextMetal, nextPurityRaw);
      if (!purityCheck.ok) {
        res.status(400).json({ error: purityCheck.error });
        return;
      }
      updateData.purity = purityCheck.normalized;
    }

    if (weight !== undefined) {
      const netWeight = parseWeight(weight);
      if (netWeight == null || netWeight <= 0) {
        res.status(400).json({ error: "Net weight must be greater than zero" });
        return;
      }
      updateData.weight = String(netWeight);
    }
    if (gross_weight !== undefined) {
      if (gross_weight === null || gross_weight === "") {
        updateData.grossWeight = null;
      } else {
        const gw = parseWeight(gross_weight);
        if (gw == null) {
          res.status(400).json({ error: "Gross weight must be a non-negative number" });
          return;
        }
        updateData.grossWeight = String(gw);
      }
    }
    let newQuantity: number | undefined;
    if (quantity !== undefined) {
      const role = req.session.user?.role;
      if (role !== "owner" && role !== "manager") {
        res.status(403).json({ error: "Only managers and owners can change product quantity" });
        return;
      }
      const parsedQty = parseNonNegativeIntegerQuantity(quantity);
      if (parsedQty === null) {
        res.status(400).json({ error: "Quantity must be a non-negative whole number" });
        return;
      }
      newQuantity = parsedQty;
    }
    if (metal_type !== undefined) updateData.metalType = nextMetal;
    if (making_charge !== undefined) updateData.makingCharge = String(making_charge);
    if (making_charge_type !== undefined) {
      updateData.makingChargeType = making_charge_type === "percentage" ? "percentage" : "fixed";
    }
    if (status !== undefined && newQuantity === undefined) {
      updateData.status = status === "sold" ? "sold" : "in_stock";
    }
    if (barcode !== undefined) {
      const code = normalizeBarcode(String(barcode));
      if (!code) {
        res.status(400).json({ error: "Barcode cannot be empty" });
        return;
      }
      await ensureUniqueBarcode(code, id);
      updateData.barcode = code;
    }
    if (huid !== undefined) {
      const huidErr = validateHuidInput(huid);
      if (huidErr) {
        res.status(400).json({ error: huidErr });
        return;
      }
      updateData.huid = normalizeHuid(huid);
    }

    const [existingForHuid] = await db.select().from(productsTable).where(eq(productsTable.id, id)).limit(1);
    if (!existingForHuid) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const nextHuid = huid !== undefined ? (updateData.huid as string | null) : (existingForHuid.huid ?? null);
    const nextQty = newQuantity !== undefined ? newQuantity : existingForHuid.quantity;
    const pieceErr = huidPieceQuantityError(nextHuid, nextQty);
    if (pieceErr) {
      res.status(400).json({ error: pieceErr });
      return;
    }
    if (nextHuid) {
      try {
        await assertHuidAvailable(db, nextHuid, id);
      } catch (err) {
        if (err instanceof Error && err.message === "HUID_TAKEN") {
          res.status(409).json({ error: "This HUID is already assigned to another piece" });
          return;
        }
        throw err;
      }
    }

    if (Object.keys(updateData).length === 0 && newQuantity === undefined) {
      res.status(400).json({ error: "Nothing to update" });
      return;
    }

    const sessionUser = req.session.user!;

    if (newQuantity !== undefined) {
      const [currentProduct] = await db.select().from(productsTable).where(eq(productsTable.id, id)).limit(1);
      if (!currentProduct) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      const blockedReason = quantityEditBlockedReason(currentProduct);
      if (blockedReason) {
        res.status(400).json({ error: blockedReason });
        return;
      }

      const product = await db.transaction(async (tx) => {
        await applyProductQuantityChange(tx, {
          productId: id,
          newQuantity,
          expectedQuantity,
          user: sessionUser,
        });

        if (Object.keys(updateData).length > 0) {
          await tx.update(productsTable).set(updateData).where(eq(productsTable.id, id));
        }

        const [updated] = await tx.select().from(productsTable).where(eq(productsTable.id, id));
        return updated;
      });

      const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, id));
      invalidateVirtualDisplayCodeCache();
      res.json(await withExtras({ ...product, images }));
      return;
    }

    const [product] = await db.update(productsTable).set(updateData).where(eq(productsTable.id, id)).returning();
    const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, id));
    invalidateVirtualDisplayCodeCache();
    res.json(await withExtras({ ...product, images }));
  } catch (err) {
    logger.error({ err }, "Update product error");
    const message = err instanceof Error ? err.message : "Internal server error";
    if (message === "NOT_FOUND") {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (message === "STALE_QUANTITY") {
      res.status(409).json({ error: "Product quantity changed since preview. Refresh and try again." });
      return;
    }
    if (message.includes("Barcode")) {
      res.status(409).json({ error: message });
      return;
    }
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/products/:id", requireManagement, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    await db.transaction(async (tx) => {
      await tx.execute(sql`DELETE FROM stock_adjustments WHERE product_id = ${id}`);
      await tx.execute(sql`DELETE FROM opening_stock_records WHERE product_id = ${id}`);
      await tx.delete(stockMovementsTable).where(eq(stockMovementsTable.productId, id));
      await tx.execute(
        sql`DELETE FROM material_lot_movements WHERE entity_type = 'material_finished_product' AND entity_id = ${id}`,
      );
      await tx.delete(productImagesTable).where(eq(productImagesTable.productId, id));
      await tx.delete(productsTable).where(eq(productsTable.id, id));
    });
    invalidateVirtualDisplayCodeCache();
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Delete product error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/products/:id/images", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: "Invalid product ID" });
      return;
    }

    const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!url) {
      res.status(400).json({ error: "Image URL is required" });
      return;
    }

    const [product] = await db
      .select({ id: productsTable.id })
      .from(productsTable)
      .where(eq(productsTable.id, id))
      .limit(1);
    if (!product) {
      res.status(404).json({ error: "Product not found" });
      return;
    }

    // Reject retargeting: URL object path must be under products/{id}/…
    const bound = validateProductBoundImageUrl(url, id);
    if (!bound.ok) {
      res.status(400).json({ error: bound.error });
      return;
    }

    const [image] = await db.insert(productImagesTable).values({ productId: id, url }).returning();
    res.status(201).json(image);
  } catch (err) {
    logger.error({ err }, "Add product image error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/products/:id/images/:imageId", requireStaff, async (req, res) => {
  try {
    const imageId = parseInt(req.params.imageId as string);
    await db.delete(productImagesTable).where(eq(productImagesTable.id, imageId));
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Delete product image error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
