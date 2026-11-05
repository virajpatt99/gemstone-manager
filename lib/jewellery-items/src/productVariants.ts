/** Colour variants and quantity-tracked items. Existing products stay labeled pieces. */

export const TRACKING_LABELED = "labeled";
export const TRACKING_QUANTITY = "quantity";
export const TRACKING_DESIGN = "design";
export const TRACKING_VARIANT = "variant";

export type ProductTrackingMode =
  | typeof TRACKING_LABELED
  | typeof TRACKING_QUANTITY
  | typeof TRACKING_DESIGN
  | typeof TRACKING_VARIANT;

export type VariantDraft = {
  color: string;
  quantity: number;
  /** Blank uses the design weight. A number is this colour's own weight. */
  weight?: string | number | null;
};

export type PlannedVariant = {
  color: string;
  quantity: number;
  weight: string;
  trackingMode: typeof TRACKING_VARIANT;
};

type ProductLike = {
  id?: number;
  name?: string | null;
  quantity?: number | string | null;
  weight?: string | number | null;
  barcode?: string | null;
  display_code?: string | null;
  displayCode?: string | null;
  tracking_mode?: string | null;
  trackingMode?: string | null;
  variant_color?: string | null;
  variantColor?: string | null;
  parent_product_id?: number | null;
  parentProductId?: number | null;
  deactivated_at?: string | Date | null;
  deactivatedAt?: string | Date | null;
  huid?: string | null;
  status?: string | null;
  category?: string | null;
};

export function colourKey(color: string): string {
  return color.trim().toLowerCase();
}

/** A variant with no deactivation timestamp can be sold. Other products are always active. */
export function isVariantActive(product: ProductLike | null | undefined): boolean {
  if (!product || !isColourVariant(product)) return true;
  const raw = product.deactivated_at ?? product.deactivatedAt;
  return raw == null || String(raw).trim() === "";
}

export function productTrackingMode(product: ProductLike | null | undefined): ProductTrackingMode {
  const raw = String(product?.tracking_mode ?? product?.trackingMode ?? TRACKING_LABELED).trim();
  if (raw === TRACKING_QUANTITY || raw === TRACKING_DESIGN || raw === TRACKING_VARIANT) return raw;
  return TRACKING_LABELED;
}

export function variantColorOf(product: ProductLike | null | undefined): string {
  return String(product?.variant_color ?? product?.variantColor ?? "").trim();
}

export function parentProductIdOf(product: ProductLike | null | undefined): number | null {
  const raw = product?.parent_product_id ?? product?.parentProductId;
  const id = Number(raw);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export function isDesignParent(product: ProductLike | null | undefined): boolean {
  return productTrackingMode(product) === TRACKING_DESIGN;
}

export function isColourVariant(product: ProductLike | null | undefined): boolean {
  return productTrackingMode(product) === TRACKING_VARIANT;
}

export function isQuantityTracked(product: ProductLike | null | undefined): boolean {
  return productTrackingMode(product) === TRACKING_QUANTITY;
}

/** Labeled pieces and colour variants get tags. Quantity items and design parents do not. */
export function requiresIndividualLabel(product: ProductLike | null | undefined): boolean {
  const mode = productTrackingMode(product);
  return mode === TRACKING_LABELED || mode === TRACKING_VARIANT;
}

export function productQuantityOf(product: { quantity?: number | string | null } | null | undefined): number {
  const n = parseInt(String(product?.quantity ?? 0), 10);
  return Number.isFinite(n) ? n : 0;
}

export function combinedVariantQuantity(variants: Array<{ quantity?: number | string | null }>): number {
  return variants.reduce((sum, variant) => sum + productQuantityOf(variant), 0);
}

export function saleDescription(product: ProductLike): string {
  const name = String(product.name ?? "").trim() || "Item";
  const color = variantColorOf(product);
  return color ? `${name} · ${color}` : name;
}

const OPENING_STOCK_COLOUR = /^Opening stock ·\s*(.+)$/i;

export type MovementIdentity = {
  productName?: string | null;
  variantColor?: string | null;
  labelSnapshot?: string | null;
  colorSnapshot?: string | null;
  saleDescription?: string | null;
  saleVariantColor?: string | null;
  exchangeDescription?: string | null;
  movementType?: string | null;
  reason?: string | null;
};

/** Colour stored in the opening-stock reason written when a variant is created. */
export function openingStockColour(reason: string | null | undefined): string | null {
  const match = String(reason ?? "").trim().match(OPENING_STOCK_COLOUR);
  const color = match?.[1]?.trim() ?? "";
  return color || null;
}

/**
 * Label for a stock movement.
 * A stored snapshot or sale-line description wins over the product's current name,
 * so a later colour rename does not rewrite older movements.
 * Opening stock created before snapshots uses the colour in its reason.
 * Other old movements fall back to the current colour because no earlier colour was stored.
 */
export function movementProductLabel(input: MovementIdentity): { name: string; color: string | null } {
  const currentName = String(input.productName ?? "").trim() || "Item";
  const snapshot = String(input.labelSnapshot ?? "").trim();
  if (snapshot) {
    const color = String(input.colorSnapshot ?? "").trim();
    return { name: snapshot, color: color || null };
  }
  const saleDescription = String(input.saleDescription ?? "").trim();
  if (saleDescription) {
    const color = String(input.saleVariantColor ?? "").trim();
    return { name: saleDescription, color: color || null };
  }
  const exchangeDescription = String(input.exchangeDescription ?? "").trim();
  if (exchangeDescription) return { name: exchangeDescription, color: null };
  const saleColor = String(input.saleVariantColor ?? "").trim();
  if (saleColor) return { name: `${currentName} · ${saleColor}`, color: saleColor };
  const opening = openingStockColour(input.reason);
  if (opening) return { name: `${currentName} · ${opening}`, color: opening };
  const currentColor = String(input.variantColor ?? "").trim();
  if (currentColor) return { name: `${currentName} · ${currentColor}`, color: currentColor };
  return { name: currentName, color: null };
}

export function appendVariantColor(name: string, product: ProductLike | null | undefined): string {
  const color = variantColorOf(product);
  if (!color) return name;
  if (name.toLowerCase().includes(color.toLowerCase())) return name;
  return `${name} · ${color}`;
}

export function parseVariantDrafts(raw: unknown): { ok: true; variants: VariantDraft[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: "Add at least one colour" };
  }
  const variants: VariantDraft[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    const color = String((row as VariantDraft)?.color ?? "").trim();
    if (!color) return { ok: false, error: "Each colour needs a name" };
    const key = color.toLowerCase();
    if (seen.has(key)) return { ok: false, error: `Colour "${color}" is listed more than once` };
    seen.add(key);
    const quantity = parseInt(String((row as VariantDraft)?.quantity ?? 0), 10);
    if (!Number.isFinite(quantity) || quantity < 0) {
      return { ok: false, error: `Quantity for ${color} must be zero or more` };
    }
    const weightRaw = (row as VariantDraft)?.weight;
    variants.push({
      color,
      quantity,
      weight: weightRaw == null || String(weightRaw).trim() === "" ? null : String(weightRaw).trim(),
    });
  }
  return { ok: true, variants };
}

export function planColourVariants(
  sharedWeight: string,
  drafts: VariantDraft[],
): { ok: true; variants: PlannedVariant[] } | { ok: false; error: string } {
  const variants: PlannedVariant[] = [];
  for (const draft of drafts) {
    const own = draft.weight == null || String(draft.weight).trim() === "" ? sharedWeight : String(draft.weight).trim();
    const weight = Number.parseFloat(own);
    if (!Number.isFinite(weight) || weight <= 0) {
      return { ok: false, error: `Weight for ${draft.color} must be greater than zero` };
    }
    variants.push({
      color: draft.color,
      quantity: draft.quantity,
      weight: String(weight),
      trackingMode: TRACKING_VARIANT,
    });
  }
  return { ok: true, variants };
}

/** Colours can only be added to a saved design parent. */
export function variantAddTargetError(product: ProductLike | null | undefined): string | null {
  const mode = productTrackingMode(product);
  if (mode === TRACKING_DESIGN) return null;
  if (mode === TRACKING_QUANTITY) return "Quantity-tracked items do not have colour variants";
  if (mode === TRACKING_VARIANT) return "Add colours on the parent design, not on a colour";
  return "Only a design can have colour variants";
}

/** Active and inactive colours stay unique under one design. */
export function duplicateColourError(existingColours: string[], incoming: string[]): string | null {
  const seen = new Set(existingColours.map(colourKey).filter(Boolean));
  const batch = new Set<string>();
  for (const color of incoming) {
    const key = colourKey(color);
    if (!key) return "Each colour needs a name";
    const label = color.trim();
    if (batch.has(key)) return `Colour "${label}" is listed more than once`;
    if (seen.has(key)) return `Colour "${label}" is already on this design`;
    batch.add(key);
  }
  return null;
}

/** Renaming a colour keeps the same product and barcode. */
export function renameVariantColour<T extends ProductLike>(variant: T, color: string): T {
  return { ...variant, variant_color: color.trim(), barcode: variant.barcode ?? null };
}

/** Deactivation keeps identity, barcode, quantity, and movement history. */
export function deactivateVariant<T extends ProductLike>(variant: T, deactivatedAt: string): T {
  return {
    ...variant,
    deactivated_at: deactivatedAt,
    quantity: variant.quantity,
    barcode: variant.barcode ?? null,
  };
}

export type StockLine = { productId: number; pcs: number };

export type StockProduct = ProductLike & { id: number; quantity: number };

export function applySaleStock(
  products: StockProduct[],
  lines: StockLine[],
): { ok: true; movements: Array<{ productId: number; before: number; delta: number; after: number; color: string | null }> } | { ok: false; error: string } {
  const byId = new Map(products.map((product) => [product.id, { ...product, quantity: productQuantityOf(product) }]));
  const needed = new Map<number, number>();
  for (const line of lines) {
    needed.set(line.productId, (needed.get(line.productId) ?? 0) + line.pcs);
  }
  const movements = [];
  for (const [productId, pcs] of needed) {
    const product = byId.get(productId);
    if (!product) return { ok: false, error: `Product ${productId} not found` };
    if (isDesignParent(product)) {
      return { ok: false, error: `Choose a colour of ${product.name ?? "this design"}` };
    }
    if (!isVariantActive(product)) {
      return { ok: false, error: `${saleDescription(product)} is not available for new sales` };
    }
    if (product.quantity < pcs) {
      return { ok: false, error: `Insufficient stock for ${saleDescription(product)} (need ${pcs}, have ${product.quantity})` };
    }
    const after = product.quantity - pcs;
    movements.push({
      productId,
      before: product.quantity,
      delta: -pcs,
      after,
      color: variantColorOf(product) || null,
    });
    product.quantity = after;
  }
  return { ok: true, movements };
}

export function restoreSaleStock(
  products: StockProduct[],
  lines: StockLine[],
): { ok: true; movements: Array<{ productId: number; before: number; delta: number; after: number }> } | { ok: false; error: string } {
  const byId = new Map(products.map((product) => [product.id, { ...product, quantity: productQuantityOf(product) }]));
  const movements = [];
  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product) return { ok: false, error: `Product ${line.productId} not found` };
    const after = product.quantity + line.pcs;
    movements.push({ productId: line.productId, before: product.quantity, delta: line.pcs, after });
    product.quantity = after;
  }
  return { ok: true, movements };
}

export function findProductByCode<T extends ProductLike>(products: T[], code: string): T | null {
  const query = code.trim().toLowerCase();
  if (!query) return null;
  return products.find((product) => {
    const barcode = String(product.barcode ?? "").trim().toLowerCase();
    const display = String(product.display_code ?? product.displayCode ?? "").trim().toLowerCase();
    return barcode === query || display === query;
  }) ?? null;
}

/** A design barcode does not choose a colour. Variant barcodes resolve to that colour only. */
export function resolveBarcodeForSale<T extends ProductLike>(
  products: T[],
  code: string,
): { kind: "product"; product: T } | { kind: "choose-colour"; product: T } | { kind: "missing" } {
  const product = findProductByCode(products, code);
  if (!product) return { kind: "missing" };
  if (isDesignParent(product)) return { kind: "choose-colour", product };
  return { kind: "product", product };
}

export type CatalogPieceCount = { products: number; pieces: number };

export function emptyCatalogPieceCount(): CatalogPieceCount {
  return { products: 0, pieces: 0 };
}

/**
 * Sold / out-of-stock catalogue piece (HUID or quantity-tracked).
 * Zero remaining quantity or status `sold` → Sold Products / Out of Stock.
 */
export function isSoldCatalogPiece(product: ProductLike | null | undefined): boolean {
  if (!product) return false;
  return productQuantityOf(product) <= 0 || String(product?.status ?? "").trim() === "sold";
}

/** Design parents are not sellable. Deactivated colours stay in history but are not available stock. */
export function isSellableCatalogProduct(product: ProductLike | null | undefined): boolean {
  if (!product || isDesignParent(product)) return false;
  if (isColourVariant(product) && !isVariantActive(product)) return false;
  return true;
}

export type CatalogInventorySummary = {
  available: CatalogPieceCount;
  sold: CatalogPieceCount;
  availableByCategory: Record<string, CatalogPieceCount>;
  soldByCategory: Record<string, CatalogPieceCount>;
};

function addCatalogCount(target: CatalogPieceCount, pieces: number) {
  target.products += 1;
  target.pieces += pieces;
}

/**
 * Sellable product records and physical pieces from one product list.
 * A colour is its own product. A design parent is omitted. Quantity-tracked stock uses its unit count.
 */
export function catalogInventorySummary(products: ProductLike[]): CatalogInventorySummary {
  const available = emptyCatalogPieceCount();
  const sold = emptyCatalogPieceCount();
  const availableByCategory: Record<string, CatalogPieceCount> = {};
  const soldByCategory: Record<string, CatalogPieceCount> = {};
  for (const product of products) {
    if (!isSellableCatalogProduct(product)) continue;
    const pieces = Math.max(0, productQuantityOf(product));
    const category = String(product.category ?? "").trim();
    const soldPiece = isSoldCatalogPiece(product);
    addCatalogCount(soldPiece ? sold : available, pieces);
    const byCategory = soldPiece ? soldByCategory : availableByCategory;
    const row = byCategory[category] ?? emptyCatalogPieceCount();
    addCatalogCount(row, pieces);
    byCategory[category] = row;
  }
  return { available, sold, availableByCategory, soldByCategory };
}

export function catalogCountFor(
  summary: CatalogInventorySummary,
  view: "available" | "sold",
  category: string,
): CatalogPieceCount {
  if (!category) return view === "sold" ? summary.sold : summary.available;
  const map = view === "sold" ? summary.soldByCategory : summary.availableByCategory;
  return map[category] ?? emptyCatalogPieceCount();
}

export function catalogGroups<T extends ProductLike & { id: number }>(products: T[]): Array<{ product: T; variants: T[] }> {
  const ids = new Set(products.map((product) => product.id));
  const children = new Map<number, T[]>();
  for (const product of products) {
    const parentId = parentProductIdOf(product);
    if (isColourVariant(product) && parentId) {
      const list = children.get(parentId) ?? [];
      list.push(product);
      children.set(parentId, list);
    }
  }
  return products
    .filter((product) => {
      const parentId = parentProductIdOf(product);
      return !(isColourVariant(product) && parentId && ids.has(parentId));
    })
    .map((product) => ({ product, variants: children.get(product.id) ?? [] }));
}

/** Existing products keep metal value plus making charge until an owner chooses otherwise. */
export const PRICING_METAL_PLUS_MAKING = "metal_plus_making";
export const PRICING_FIXED_DESIGN_PRICE = "fixed_design_price";

export type ProductPricingMode =
  | typeof PRICING_METAL_PLUS_MAKING
  | typeof PRICING_FIXED_DESIGN_PRICE;

type PricingCarrier = {
  pricing_mode?: string | null;
  pricingMode?: string | null;
  design_price?: string | number | null;
  designPrice?: string | number | null;
};

export function productPricingMode(product: PricingCarrier | null | undefined): ProductPricingMode {
  const raw = String(product?.pricing_mode ?? product?.pricingMode ?? "").trim();
  return raw === PRICING_FIXED_DESIGN_PRICE ? PRICING_FIXED_DESIGN_PRICE : PRICING_METAL_PLUS_MAKING;
}

export function isFixedDesignPrice(product: PricingCarrier | null | undefined): boolean {
  return productPricingMode(product) === PRICING_FIXED_DESIGN_PRICE;
}

/** Per-piece pre-GST design price. Null when the product has no saved fixed price. */
export function productDesignPrice(product: PricingCarrier | null | undefined): number | null {
  const raw = product?.design_price ?? product?.designPrice;
  if (raw == null || String(raw).trim() === "") return null;
  const amount = Number(raw);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100) / 100;
}

export function resolveDesignPricing(input: {
  trackingMode: string;
  modeRaw?: unknown;
  priceRaw?: unknown;
  modeProvided?: boolean;
  priceProvided?: boolean;
  currentMode?: string | null;
  currentPrice?: string | number | null;
}): { ok: true; pricingMode: ProductPricingMode; designPrice: string | null } | { ok: false; error: string } {
  const currentMode = input.currentMode === PRICING_FIXED_DESIGN_PRICE
    ? PRICING_FIXED_DESIGN_PRICE
    : PRICING_METAL_PLUS_MAKING;
  let mode: ProductPricingMode = currentMode;
  if (input.modeProvided) {
    const raw = String(input.modeRaw ?? "").trim();
    if (raw !== PRICING_METAL_PLUS_MAKING && raw !== PRICING_FIXED_DESIGN_PRICE) {
      return { ok: false, error: "Unknown pricing mode" };
    }
    mode = raw;
  }

  const priceText = input.priceProvided ? input.priceRaw : input.currentPrice;
  const pricePresent = input.priceProvided && priceText != null && String(priceText).trim() !== "";
  const designProduct = input.trackingMode === TRACKING_DESIGN;
  if (!designProduct && (mode === PRICING_FIXED_DESIGN_PRICE || pricePresent)) {
    return { ok: false, error: "Fixed design price is only for a design with colours" };
  }
  if (!designProduct) {
    return { ok: true, pricingMode: PRICING_METAL_PLUS_MAKING, designPrice: null };
  }
  if (mode === PRICING_METAL_PLUS_MAKING) {
    if (pricePresent) {
      return { ok: false, error: "Fixed design price is only saved in fixed design pricing" };
    }
    return { ok: true, pricingMode: PRICING_METAL_PLUS_MAKING, designPrice: null };
  }

  if (priceText == null || String(priceText).trim() === "") {
    return { ok: false, error: "Enter the fixed design price" };
  }
  const amount = Number(priceText);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Fixed design price must be greater than zero" };
  }
  return {
    ok: true,
    pricingMode: PRICING_FIXED_DESIGN_PRICE,
    designPrice: (Math.round(amount * 100) / 100).toFixed(2),
  };
}
