import { Router } from "express";
import { db, productsTable, productImagesTable, saleItemsTable, salesTable, stockMovementsTable } from "@workspace/db";
import { eq, ilike, and, or, desc, inArray, sql } from "drizzle-orm";
import {
  allocateProductDisplayCode,
  getJewelleryItemType,
  isProductCategory,
  searchItemTypeKeys,
  validateMetalPurity,
  isInventoryCatalogProduct,
  isDesignParent,
  isColourVariant,
  parseVariantDrafts,
  planColourVariants,
  PRICING_FIXED_DESIGN_PRICE,
  resolveDesignPricing,
  variantAddTargetError,
  duplicateColourError,
  TRACKING_DESIGN,
  TRACKING_QUANTITY,
  TRACKING_VARIANT,
  type ProductMetal,
} from "@workspace/jewellery-items";
import { createPostgresBusinessRefCounterAdapter } from "../lib/businessRefCounter";
import { requireStaff, requireManagement, requireOwner } from "../middlewares/auth";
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
import { assertActiveHuidAvailable } from "../lib/huidOwnership";
import { validateProductBoundImageUrl } from "../lib/productImageBinding";
import {
  deleteProductImageRecord,
  listDisplayImagesForProduct,
  listProductImages,
  setPrimaryProductImage,
} from "../lib/productImages";

const router = Router();

/** New design products always use metal + making. Fixed design price remains only for legacy rows. */
const NEW_FIXED_DESIGN_PRICE_BLOCKED =
  "Design products use metal rate plus making charge. Fixed design price cannot be set on new or converted products.";

function resolveProductMetal(value: unknown): ProductMetal {
  return value === "silver" ? "silver" : "gold";
}

async function assertHuidAvailable(
  tx: { execute: typeof db.execute },
  huid: string,
  exceptId?: number,
): Promise<void> {
  await assertActiveHuidAvailable(tx, huid, { exceptProductId: exceptId ?? null });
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

async function syncDesignChildren(
  tx: { update: typeof db.update },
  existing: { id: number; trackingMode?: string | null; weight: string },
  updateData: Partial<typeof productsTable.$inferInsert>,
) {
  if (existing.trackingMode !== TRACKING_DESIGN) return;
  const shared: Partial<typeof productsTable.$inferInsert> = {};
  if (updateData.name !== undefined) shared.name = updateData.name;
  if (updateData.purity !== undefined) shared.purity = updateData.purity;
  if (updateData.category !== undefined) shared.category = updateData.category;
  if (updateData.metalType !== undefined) shared.metalType = updateData.metalType;
  if (updateData.makingCharge !== undefined) shared.makingCharge = updateData.makingCharge;
  if (updateData.makingChargeType !== undefined) shared.makingChargeType = updateData.makingChargeType;
  if (updateData.pricingMode !== undefined) shared.pricingMode = updateData.pricingMode;
  if (updateData.designPrice !== undefined) shared.designPrice = updateData.designPrice;
  if (updateData.itemTypeKey !== undefined) shared.itemTypeKey = updateData.itemTypeKey;
  if (updateData.notes !== undefined) shared.notes = updateData.notes;
  if (Object.keys(shared).length > 0) {
    await tx.update(productsTable).set(shared).where(eq(productsTable.parentProductId, existing.id));
  }
  if (updateData.weight !== undefined) {
    await tx.update(productsTable).set({ weight: updateData.weight }).where(and(
      eq(productsTable.parentProductId, existing.id),
      eq(productsTable.weight, existing.weight),
    ));
  }
}

const PRODUCT_PATCH_OWNER_FIELDS = new Set([
  "name", "category", "barcode", "huid", "purity", "notes",
  "metal_type", "metalType", "gross_weight", "grossWeight",
  "making_charge", "makingCharge", "making_charge_type", "makingChargeType",
  "pricing_mode", "pricingMode", "design_price", "designPrice",
  "status", "item_type_key", "itemTypeKey", "weight",
]);
const PRODUCT_PATCH_LOCKED_FIELDS = new Set([
  "display_code", "displayCode", "tracking_mode", "trackingMode",
  "parent_product_id", "parentProductId",
]);
const PRODUCT_PATCH_COLOUR_FIELDS = new Set(["variant_color", "variantColor", "active", "weight"]);
const PRODUCT_PATCH_QUANTITY_FIELDS = new Set(["quantity", "expectedQuantity"]);

function pricingFieldsFrom(body: Record<string, any>) {
  const modeProvided = Object.prototype.hasOwnProperty.call(body, "pricing_mode")
    || Object.prototype.hasOwnProperty.call(body, "pricingMode");
  const priceProvided = Object.prototype.hasOwnProperty.call(body, "design_price")
    || Object.prototype.hasOwnProperty.call(body, "designPrice");
  return {
    modeProvided,
    priceProvided,
    modeRaw: body.pricing_mode ?? body.pricingMode,
    priceRaw: body.design_price ?? body.designPrice,
  };
}

function productPatchAuthError(
  role: string | undefined,
  body: Record<string, any>,
  existing: { trackingMode?: string | null },
): { status: number; error: string } | null {
  if (role !== "owner" && role !== "manager" && role !== "worker") {
    return { status: 403, error: "Forbidden" };
  }
  const colour = isColourVariant(existing);
  for (const key of Object.keys(body)) {
    if (PRODUCT_PATCH_LOCKED_FIELDS.has(key)) {
      return role === "owner"
        ? { status: 400, error: "This product field cannot be changed" }
        : { status: 403, error: "Forbidden" };
    }
    const known = PRODUCT_PATCH_OWNER_FIELDS.has(key)
      || PRODUCT_PATCH_COLOUR_FIELDS.has(key)
      || PRODUCT_PATCH_QUANTITY_FIELDS.has(key);
    if (!known) {
      return role === "owner"
        ? { status: 400, error: "Unknown product field" }
        : { status: 403, error: "Forbidden" };
    }
    if (role === "owner") continue;
    if (role === "worker") return { status: 403, error: "Forbidden" };
    if (PRODUCT_PATCH_QUANTITY_FIELDS.has(key)) continue;
    if (colour && PRODUCT_PATCH_COLOUR_FIELDS.has(key)) continue;
    return { status: 403, error: "Forbidden" };
  }
  return null;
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
        ilike(productsTable.variantColor, `%${term}%`),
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
    const products = await query.orderBy(desc(productsTable.createdAt), desc(productsTable.id));
    const catalogOnly = req.query.catalog !== "all";
    const withImages = await Promise.all(
      products
        .filter((p) => !catalogOnly || isInventoryCatalogProduct(p))
        .map(async (p) => {
        const images = await listDisplayImagesForProduct(p.id, p.parentProductId);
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

    const trackingRaw = String(req.body.tracking_mode ?? req.body.trackingMode ?? "labeled").trim();
    const trackingMode = trackingRaw === TRACKING_QUANTITY || trackingRaw === TRACKING_DESIGN ? trackingRaw : "labeled";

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
    if (!isProductCategory(category)) {
      res.status(400).json({ error: "Invalid category" });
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
    } else if (requestedQty > 0 && trackingMode !== TRACKING_QUANTITY && trackingMode !== TRACKING_DESIGN) {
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

    if (trackingMode === TRACKING_DESIGN || trackingMode === TRACKING_QUANTITY) {
      if (originType || normalizedHuid) {
        res.status(400).json({ error: "HUID pieces stay individually labeled" });
        return;
      }
      const pricingInput = pricingFieldsFrom(req.body ?? {});
      const pricing = resolveDesignPricing({
        trackingMode,
        ...pricingInput,
        currentMode: "metal_plus_making",
        currentPrice: null,
      });
      if (!pricing.ok) {
        res.status(400).json({ error: pricing.error });
        return;
      }
      if (pricing.pricingMode === PRICING_FIXED_DESIGN_PRICE) {
        res.status(400).json({ error: NEW_FIXED_DESIGN_PRICE_BLOCKED });
        return;
      }
      const sessionUser = req.session.user!;
      const shared = {
        name: resolvedName,
        itemTypeKey,
        category,
        purity: purityCheck.normalized,
        notes: notes?.trim() || null,
        metalType: metal,
        grossWeight: grossWeight != null ? String(grossWeight) : null,
        makingCharge: making_charge != null ? String(making_charge) : "0",
        makingChargeType: making_charge_type === "percentage" ? "percentage" : "fixed",
      };
      const created = await db.transaction(async (tx) => {
        const refCounter = createPostgresBusinessRefCounterAdapter(tx);
        const allocate = () => allocateProductDisplayCode(refCounter, {
          itemTypeKey,
          metalType: metal,
          legacyCategory: category,
        });
        const openStock = async (productId: number, nextQty: number, reason: string) => {
          if (nextQty <= 0) return;
          if (sessionUser.role !== "owner" && sessionUser.role !== "manager") {
            throw new Error("STOCK_ROLE");
          }
          await applyProductQuantityChange(tx, {
            productId,
            newQuantity: nextQty,
            expectedQuantity: 0,
            user: sessionUser,
            reason,
          });
        };
        const assignBarcode = async (productId: number, requested?: string) => {
          let assignedBarcode = normalizeBarcode(requested ?? "");
          if (assignedBarcode) {
            const taken = await tx.select({ id: productsTable.id })
              .from(productsTable)
              .where(eq(productsTable.barcode, assignedBarcode))
              .limit(1);
            if (taken.length && taken[0].id !== productId) {
              throw new Error(`Barcode "${assignedBarcode}" is already assigned`);
            }
          } else {
            assignedBarcode = defaultBarcodeForId(productId);
          }
          await tx.update(productsTable).set({ barcode: assignedBarcode }).where(eq(productsTable.id, productId));
        };
        if (trackingMode === TRACKING_QUANTITY) {
          const { displayCode } = await allocate();
          const [product] = await tx.insert(productsTable).values({
            ...shared,
            displayCode,
            weight: String(netWeight),
            quantity: 0,
            status: "sold",
            trackingMode: TRACKING_QUANTITY,
          }).returning();
          await assignBarcode(product.id, barcode?.trim());
          await openStock(product.id, requestedQty, "Quantity-tracked opening quantity");
          const [fresh] = await tx.select().from(productsTable).where(eq(productsTable.id, product.id));
          return fresh ?? product;
        }
        const drafts = parseVariantDrafts(req.body.variants);
        if (!drafts.ok) throw new Error(drafts.error);
        const planned = planColourVariants(String(netWeight), drafts.variants);
        if (!planned.ok) throw new Error(planned.error);
        const { displayCode } = await allocate();
        const [parent] = await tx.insert(productsTable).values({
          ...shared,
          displayCode,
          weight: String(netWeight),
          quantity: 0,
          status: "sold",
          trackingMode: TRACKING_DESIGN,
          pricingMode: pricing.pricingMode,
          designPrice: pricing.designPrice,
        }).returning();
        await assignBarcode(parent.id, barcode?.trim());
        const children = [];
        for (const variant of planned.variants) {
          const childCode = await allocate();
          const [child] = await tx.insert(productsTable).values({
            ...shared,
            name: resolvedName,
            displayCode: childCode.displayCode,
            weight: variant.weight,
            quantity: 0,
            status: "sold",
            trackingMode: TRACKING_VARIANT,
            parentProductId: parent.id,
            variantColor: variant.color,
            pricingMode: pricing.pricingMode,
            designPrice: pricing.designPrice,
          }).returning();
          await assignBarcode(child.id);
          await openStock(child.id, variant.quantity, `Opening stock · ${variant.color}`);
          const [freshChild] = await tx.select().from(productsTable).where(eq(productsTable.id, child.id));
          children.push(freshChild ?? child);
        }
        const [freshParent] = await tx.select().from(productsTable).where(eq(productsTable.id, parent.id));
        return { ...(freshParent ?? parent), variants: children };
      });
      invalidateVirtualDisplayCodeCache();
      res.status(201).json(await withExtras(created as Record<string, unknown>));
      return;
    }

    const labeledPricing = resolveDesignPricing({
      trackingMode,
      ...pricingFieldsFrom(req.body ?? {}),
      currentMode: "metal_plus_making",
      currentPrice: null,
    });
    if (!labeledPricing.ok) {
      res.status(400).json({ error: labeledPricing.error });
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
        originalStockedQuantity: Math.max(0, qty),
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
    if (message === "HUID_TAKEN" || (err as { code?: string })?.code === "23505") {
      const constraint = String((err as { constraint?: string })?.constraint ?? "");
      if (message === "HUID_TAKEN" || constraint.includes("products_active_huid_unique") || constraint.includes("huid")) {
        res.status(409).json({ error: "This HUID is already assigned to another piece" });
        return;
      }
    }
    if (message === "HUID_STOCK_ROLE") {
      res.status(403).json({ error: "Only managers and owners can add a HUID piece to stock" });
      return;
    }
    if (message === "STOCK_ROLE") {
      res.status(403).json({ error: "Only managers and owners can add opening quantity" });
      return;
    }
    if (
      message.startsWith("Add at least")
      || message.startsWith("Each colour")
      || message.startsWith("Colour ")
      || message.startsWith("Quantity for")
      || message.startsWith("Weight for")
    ) {
      res.status(400).json({ error: message });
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
    if (isDesignParent(product)) {
      const variants = await db.select().from(productsTable).where(eq(productsTable.parentProductId, product.id));
      res.status(409).json({
        error: "Choose a colour of this design",
        product: await withExtras(product),
        variants: await Promise.all(variants.map((row) => withExtras(row))),
      });
      return;
    }
    const images = await listDisplayImagesForProduct(product.id, product.parentProductId);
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
    const images = await listProductImages(id);
    const variantRows = isDesignParent(product)
      ? await db.select().from(productsTable).where(eq(productsTable.parentProductId, id))
      : [];
    const variants = await Promise.all(variantRows.map((row) => withExtras(row)));
    res.json(await withExtras({ ...product, images, variants }));
  } catch (err) {
    logger.error({ err }, "Get product error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/products/:id/assign-barcode", requireOwner, async (req, res) => {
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
      const images = await listProductImages(id);
      res.json(await withExtras({ ...product, images }));
      return;
    }
    const assigned = defaultBarcodeForId(id);
    await ensureUniqueBarcode(assigned, id);
    const [updated] = await db.update(productsTable)
      .set({ barcode: assigned })
      .where(eq(productsTable.id, id))
      .returning();
    const images = await listProductImages(id);
    res.json(await withExtras({ ...updated, images }));
  } catch (err) {
    logger.error({ err }, "Assign barcode error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/products/:id/variants", requireManagement, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const [parent] = await db.select().from(productsTable).where(eq(productsTable.id, id));
    if (!parent) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const targetError = variantAddTargetError(parent);
    if (targetError) {
      res.status(400).json({ error: targetError });
      return;
    }
    const drafts = parseVariantDrafts(req.body?.variants);
    if (!drafts.ok) {
      res.status(400).json({ error: drafts.error });
      return;
    }
    const existing = await db.select().from(productsTable).where(eq(productsTable.parentProductId, id));
    const duplicate = duplicateColourError(
      existing.map((row) => row.variantColor ?? ""),
      drafts.variants.map((row) => row.color),
    );
    if (duplicate) {
      res.status(409).json({ error: duplicate });
      return;
    }
    const planned = planColourVariants(String(parent.weight), drafts.variants);
    if (!planned.ok) {
      res.status(400).json({ error: planned.error });
      return;
    }
    const sessionUser = req.session.user!;
    if (
      planned.variants.some((row) => row.quantity > 0)
      && sessionUser.role !== "owner"
      && sessionUser.role !== "manager"
    ) {
      res.status(403).json({ error: "Only managers and owners can add opening quantity" });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const refCounter = createPostgresBusinessRefCounterAdapter(tx);
      const added = [];
      for (const variant of planned.variants) {
        const childCode = await allocateProductDisplayCode(refCounter, {
          itemTypeKey: parent.itemTypeKey,
          metalType: parent.metalType === "silver" ? "silver" : "gold",
          legacyCategory: parent.category,
        });
        const [child] = await tx.insert(productsTable).values({
          name: parent.name,
          itemTypeKey: parent.itemTypeKey,
          category: parent.category,
          purity: parent.purity,
          notes: parent.notes,
          metalType: parent.metalType,
          grossWeight: parent.grossWeight,
          makingCharge: parent.makingCharge,
          makingChargeType: parent.makingChargeType,
          pricingMode: parent.pricingMode,
          designPrice: parent.designPrice,
          displayCode: childCode.displayCode,
          weight: variant.weight,
          quantity: 0,
          status: "sold",
          trackingMode: TRACKING_VARIANT,
          parentProductId: parent.id,
          variantColor: variant.color,
        }).returning();
        await tx.update(productsTable)
          .set({ barcode: defaultBarcodeForId(child.id) })
          .where(eq(productsTable.id, child.id));
        if (variant.quantity > 0) {
          await applyProductQuantityChange(tx, {
            productId: child.id,
            newQuantity: variant.quantity,
            expectedQuantity: 0,
            user: sessionUser,
            reason: `Opening stock · ${variant.color}`,
          });
        }
        const [fresh] = await tx.select().from(productsTable).where(eq(productsTable.id, child.id));
        added.push(fresh ?? child);
      }
      const after = await tx.select().from(productsTable).where(eq(productsTable.parentProductId, id));
      for (const prior of existing) {
        const now = after.find((row) => row.id === prior.id);
        if (!now || now.quantity !== prior.quantity || now.barcode !== prior.barcode || now.variantColor !== prior.variantColor) {
          throw new Error("EXISTING_VARIANT_CHANGED");
        }
      }
      const [freshParent] = await tx.select().from(productsTable).where(eq(productsTable.id, id));
      return { parent: freshParent ?? parent, added };
    });

    invalidateVirtualDisplayCodeCache();
    res.status(201).json({
      product: await withExtras(created.parent as Record<string, unknown>),
      variants: await Promise.all(created.added.map((row) => withExtras(row as Record<string, unknown>))),
    });
  } catch (err) {
    logger.error({ err }, "Add colour variants error");
    const message = err instanceof Error ? err.message : "Internal server error";
    if (message === "STOCK_ROLE") {
      res.status(403).json({ error: "Only managers and owners can add opening quantity" });
      return;
    }
    if (message === "EXISTING_VARIANT_CHANGED") {
      res.status(409).json({ error: "Existing colours changed during save. Refresh and try again." });
      return;
    }
    if (
      message.startsWith("Add at least")
      || message.startsWith("Each colour")
      || message.startsWith("Colour ")
      || message.startsWith("Quantity for")
      || message.startsWith("Weight for")
    ) {
      res.status(400).json({ error: message });
      return;
    }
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
    const patchBody: Record<string, any> = req.body && typeof req.body === "object" ? req.body : {};
    const {
      name, category, weight, purity, quantity, notes,
      metal_type, gross_weight, making_charge, making_charge_type, status, barcode, huid,
      item_type_key, expectedQuantity,
    } = patchBody;

    const [existing] = await db.select().from(productsTable).where(eq(productsTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const patchAuth = productPatchAuthError(req.session.user?.role, patchBody, existing);
    if (patchAuth) {
      res.status(patchAuth.status).json({ error: patchAuth.error });
      return;
    }
    if (quantity !== undefined && isDesignParent(existing)) {
      res.status(400).json({ error: "Change colour quantities on each variant, not the design" });
      return;
    }

    const updateData: Partial<typeof productsTable.$inferInsert> = {};

    if (req.body.variant_color !== undefined || req.body.variantColor !== undefined) {
      if (!isColourVariant(existing)) {
        res.status(400).json({ error: "Colour names belong on a colour variant" });
        return;
      }
      const nextColor = String(req.body.variant_color ?? req.body.variantColor ?? "").trim();
      if (!nextColor) {
        res.status(400).json({ error: "Each colour needs a name" });
        return;
      }
      if (!existing.parentProductId) {
        res.status(400).json({ error: "This colour is not linked to a design" });
        return;
      }
      const siblings = await db.select().from(productsTable)
        .where(eq(productsTable.parentProductId, existing.parentProductId));
      const duplicate = duplicateColourError(
        siblings.filter((row) => row.id !== id).map((row) => row.variantColor ?? ""),
        [nextColor],
      );
      if (duplicate) {
        res.status(409).json({ error: duplicate });
        return;
      }
      // Colour renames update this variant only. Historical sale_items stay as written.
      updateData.variantColor = nextColor;
    }

    if (req.body.active !== undefined) {
      if (!isColourVariant(existing)) {
        res.status(400).json({ error: "Only a colour variant can be deactivated" });
        return;
      }
      const active = req.body.active === true || req.body.active === "true";
      updateData.deactivatedAt = active ? null : new Date();
    }

    if (name !== undefined) updateData.name = String(name).trim();
    if (item_type_key !== undefined) {
      const key = item_type_key?.trim() || null;
      if (key && !getJewelleryItemType(key)) {
        res.status(400).json({ error: "Unknown item type key" });
        return;
      }
      updateData.itemTypeKey = key;
    }
    if (category !== undefined) {
      if (category != null && category !== "" && !isProductCategory(category)) {
        res.status(400).json({ error: "Invalid category" });
        return;
      }
      updateData.category = category;
    }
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
    const pricingInput = pricingFieldsFrom(patchBody);
    if (pricingInput.modeProvided || pricingInput.priceProvided) {
      if (!isDesignParent(existing)) {
        res.status(400).json({ error: "Fixed design price is only for a design with colours" });
        return;
      }
      const pricing = resolveDesignPricing({
        trackingMode: TRACKING_DESIGN,
        ...pricingInput,
        currentMode: existing.pricingMode,
        currentPrice: existing.designPrice,
      });
      if (!pricing.ok) {
        res.status(400).json({ error: pricing.error });
        return;
      }
      if (
        pricing.pricingMode === PRICING_FIXED_DESIGN_PRICE
        && existing.pricingMode !== PRICING_FIXED_DESIGN_PRICE
      ) {
        res.status(400).json({ error: NEW_FIXED_DESIGN_PRICE_BLOCKED });
        return;
      }
      updateData.pricingMode = pricing.pricingMode;
      updateData.designPrice = pricing.designPrice;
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
          await syncDesignChildren(tx, existing, updateData);
        }

        const [updated] = await tx.select().from(productsTable).where(eq(productsTable.id, id));
        return updated;
      });

      const images = await listProductImages(id);
      invalidateVirtualDisplayCodeCache();
      res.json(await withExtras({ ...product, images }));
      return;
    }

    const [product] = await db.update(productsTable).set(updateData).where(eq(productsTable.id, id)).returning();
    await syncDesignChildren(db, existing, updateData);
    const images = await listProductImages(id);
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

    const existing = await listProductImages(id);
    // New gallery photos append after the current primary (sort_order > 0 when a primary exists).
    const nextSort = existing.length === 0 ? 0 : Math.max(...existing.map((img) => Number(img.sortOrder) || 0)) + 1;
    const [image] = await db
      .insert(productImagesTable)
      .values({ productId: id, url, sortOrder: nextSort })
      .returning();
    res.status(201).json(image);
  } catch (err) {
    logger.error({ err }, "Add product image error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/products/:id/images/:imageId/primary", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const imageId = parseInt(req.params.imageId as string);
    if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(imageId) || imageId <= 0) {
      res.status(400).json({ error: "Invalid product or image ID" });
      return;
    }
    const updated = await setPrimaryProductImage(id, imageId);
    if (!updated) {
      res.status(404).json({ error: "Image not found" });
      return;
    }
    const images = await listProductImages(id);
    res.json({ success: true, image: updated, images });
  } catch (err) {
    logger.error({ err }, "Set primary product image error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/products/:id/images/:imageId", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const imageId = parseInt(req.params.imageId as string);
    if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(imageId) || imageId <= 0) {
      res.status(400).json({ error: "Invalid product or image ID" });
      return;
    }
    const result = await deleteProductImageRecord(id, imageId);
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({ success: true, images: await listProductImages(id) });
  } catch (err) {
    logger.error({ err }, "Delete product image error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
