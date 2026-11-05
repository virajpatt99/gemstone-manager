/** Mirrors `JewelleryCategory` in index.ts (kept local to avoid circular imports). */
export type NumberingJewelleryCategory =
  | "necklace"
  | "earring"
  | "ring"
  | "bangle"
  | "anklet"
  | "nose"
  | "arm"
  | "waist"
  | "chain"
  | "pendant"
  | "other";

export type NumberingItemType = { key: string; category: NumberingJewelleryCategory };

/**
 * Planned shop-floor display codes (Phase 2 target). Not persisted until migration approved.
 * Scanning / QR / WePrint Barcode+QRCode columns remain `products.barcode` (MLJ…).
 */

export type ProductDisplayPrefix = `${"G" | "S"}${string}`;

/** Two-letter category suffixes (avoid single-letter collisions, e.g. nose vs necklace). */
export const CATEGORY_DISPLAY_SUFFIX: Record<NumberingJewelleryCategory, string> = {
  ring: "R",
  chain: "C",
  pendant: "P",
  necklace: "N",
  earring: "E",
  bangle: "B",
  anklet: "K",
  nose: "O",
  arm: "A",
  waist: "W",
  other: "X",
};

/**
 * Preferred prefixes for common item types (overrides category suffix when set).
 * Generic gold/silver pendants (`pendant`, `locket`, `custom_pendant`) intentionally use
 * category fallback → GP / SP so silver stock is not forced into GP.
 */
export const ITEM_TYPE_DISPLAY_PREFIX: Partial<Record<string, ProductDisplayPrefix>> = {
  vinti: "GR",
  chain: "GC",
  pendant_chain: "GC",
  jhumka: "GE",
  bali: "GE",
  choker: "GN",
  mangalsutra: "GN",
  kada: "GB",
  chudiyo: "GB",
  payal: "SK",
  jhanjar: "SK",
  religious_pendant: "GT",
  shiv_pendant: "GT",
  ganesh_pendant: "GT",
  om_pendant: "GM",
  silver_pendant: "SP",
};

/** Item types sharing the same explicit prefix (for migration review). */
export function sharedExplicitPrefixGroups(): { prefix: ProductDisplayPrefix; itemTypeKeys: string[] }[] {
  const byPrefix = new Map<string, string[]>();
  for (const [key, prefix] of Object.entries(ITEM_TYPE_DISPLAY_PREFIX)) {
    if (!prefix) continue;
    const list = byPrefix.get(prefix) ?? [];
    list.push(key);
    byPrefix.set(prefix, list);
  }
  return [...byPrefix.entries()]
    .filter(([, keys]) => keys.length > 1)
    .map(([prefix, itemTypeKeys]) => ({ prefix: prefix as ProductDisplayPrefix, itemTypeKeys }));
}

export function metalPrefixLetter(metalType: string | null | undefined): "G" | "S" {
  return String(metalType ?? "gold").toLowerCase() === "silver" ? "S" : "G";
}

export function resolveProductDisplayPrefix(input: {
  itemTypeKey?: string | null;
  metalType?: string | null;
  jewelleryCategory?: NumberingJewelleryCategory | null;
  legacyCategory?: string | null;
}): ProductDisplayPrefix {
  const key = String(input.itemTypeKey ?? "").trim();
  const override = key ? ITEM_TYPE_DISPLAY_PREFIX[key] : undefined;
  if (override) return override;

  const cat = input.jewelleryCategory ?? mapLegacyCategory(input.legacyCategory);
  const metal = metalPrefixLetter(input.metalType);
  const suffix = CATEGORY_DISPLAY_SUFFIX[cat];
  return `${metal}${suffix}` as ProductDisplayPrefix;
}

function mapLegacyCategory(raw: string | null | undefined): NumberingJewelleryCategory {
  const v = String(raw ?? "").toLowerCase();
  if (v === "rings" || v === "toe_ring") return "ring";
  if (v === "chains") return "chain";
  if (v === "pendants") return "pendant";
  if (v === "necklaces" || v === "mala" || v === "mangalsutra") return "necklace";
  if (v === "earrings" || v === "tops" || v === "bali" || v === "jhumka") return "earring";
  if (v === "bangles" || v === "bracelet" || v === "kada") return "bangle";
  if (v === "payal" || v === "anklet") return "anklet";
  return "other";
}

/**
 * Minimum-width numeric suffix; never truncates values above the minimum width.
 * e.g. minWidth 4 → 1→0001, 9999→9999, 10000→10000, 100000→100000
 */
export function formatSequenceNumber(sequence: number, minWidth: number): string {
  const n = Math.max(1, Math.floor(sequence));
  if (!Number.isFinite(n)) return "0".repeat(minWidth);
  return String(n).padStart(minWidth, "0");
}

/** Format sequential display code, e.g. GR0001 … GR10000 (4-digit minimum per prefix namespace). */
export function formatProductDisplayCode(prefix: ProductDisplayPrefix, sequence: number): string {
  return `${prefix}${formatSequenceNumber(sequence, 4)}`;
}

/** Purchase business number: PUR-009, PUR-010, … (3-digit minimum; never truncates above). */
export function formatPurchaseDisplayNumber(sequence: number): string {
  return `PUR-${formatSequenceNumber(sequence, 3)}`;
}

/** Customer-facing sale invoice number: MLJ-028, MLJ-029, … (3-digit minimum). */
export function formatSaleInvoiceNumber(sequence: number): string {
  return `MLJ-${formatSequenceNumber(sequence, 3)}`;
}

export function formatMaterialLotDisplayCode(input: {
  sequence: number;
  purchaseDisplayNumber?: string | null;
}): string {
  const pur = String(input.purchaseDisplayNumber ?? "").trim();
  const seq = formatSequenceNumber(input.sequence, 3);
  return pur ? `LOT-${pur}-${seq}` : `LOT-${seq}`;
}

/** Proposed DB column max lengths (migration DDL review). PostgreSQL text is unbounded; these are UI/export guidelines. */
export const PROPOSED_REFERENCE_MAX_LENGTH = {
  productDisplayCode: 32,
  purchaseNumber: 24,
  materialLotCode: 64,
} as const;

/** Stock ledger refs already use PG sequences (OS-, ADJ-, …). Product qty movements use entity refs. */
export const EXISTING_MOVEMENT_PREFIXES = {
  openingStock: "OS-",
  stockAdjustment: "ADJ-",
  materialOpening: "MOS-",
  materialAdjustment: "MAD-",
  refinement: "REF-",
  saleMovement: "SALE-",
  exchange: "MLJ-EX-",
} as const;

export function isTimestampPurchaseBillNumber(billNumber: string): boolean {
  return /^PUR-\d{8}$/.test(billNumber.trim()) && !/^PUR-\d{4}$/.test(billNumber.trim());
}

/** List item types without explicit prefix override (for migration review). */
export function itemTypesUsingCategoryPrefix(types: readonly NumberingItemType[]): string[] {
  return types.filter((t) => !ITEM_TYPE_DISPLAY_PREFIX[t.key]).map((t) => t.key);
}
