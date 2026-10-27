import { db, productsTable } from "@workspace/db";
import { eq, and, ne } from "drizzle-orm";
import { getJewelleryItemType, proposeProductMappings } from "@workspace/jewellery-items";

/** In-memory planner cache: persisted display_code unchanged; null columns get proposed codes for API/UI only. */
let virtualDisplayById: Map<number, string> | null = null;

export function invalidateVirtualDisplayCodeCache(): void {
  virtualDisplayById = null;
}

async function getVirtualDisplayCodeMap(): Promise<Map<number, string>> {
  if (virtualDisplayById) return virtualDisplayById;

  const rows = await db
    .select({
      id: productsTable.id,
      name: productsTable.name,
      barcode: productsTable.barcode,
      displayCode: productsTable.displayCode,
      itemTypeKey: productsTable.itemTypeKey,
      metalType: productsTable.metalType,
      category: productsTable.category,
    })
    .from(productsTable)
    .orderBy(productsTable.id);

  const backfillRows = rows.map((r) => ({
    id: r.id,
    name: r.name,
    barcode: r.barcode,
    display_code: r.displayCode,
    item_type_key: r.itemTypeKey,
    metal_type: r.metalType,
    category: r.category,
    jewelleryCategory: getJewelleryItemType(r.itemTypeKey ?? undefined)?.category ?? null,
  }));

  const mappings = proposeProductMappings(backfillRows, undefined, {
    displayCodes: rows.map((r) => r.displayCode),
  });

  virtualDisplayById = new Map();
  for (const r of rows) {
    const stored = String(r.displayCode ?? "").trim();
    if (stored) virtualDisplayById.set(r.id, stored);
  }
  for (const m of mappings) {
    if (!virtualDisplayById.has(m.id)) {
      virtualDisplayById.set(m.id, m.proposed_display_code);
    }
  }

  return virtualDisplayById;
}

export function normalizeBarcode(raw: string): string {
  return raw.trim();
}

export function defaultBarcodeForId(id: number): string {
  return `MLJ${String(id).padStart(8, "0")}`;
}

export function statusFromQuantity(quantity: number): "in_stock" | "sold" {
  return quantity > 0 ? "in_stock" : "sold";
}

export function parseQuantity(raw: unknown, fallback = 1): number {
  const n = parseInt(String(raw ?? fallback), 10);
  if (Number.isNaN(n) || n < 0) return -1;
  return n;
}

export function parseWeight(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = parseFloat(String(raw));
  if (Number.isNaN(n) || n < 0) return null;
  return n;
}

export async function barcodeTaken(barcode: string, excludeId?: number): Promise<boolean> {
  const code = normalizeBarcode(barcode);
  if (!code) return false;
  const conditions = [eq(productsTable.barcode, code)];
  if (excludeId != null) conditions.push(ne(productsTable.id, excludeId));
  const [row] = await db.select({ id: productsTable.id }).from(productsTable).where(and(...conditions)).limit(1);
  return Boolean(row);
}

export async function ensureUniqueBarcode(barcode: string, excludeId?: number): Promise<void> {
  if (await barcodeTaken(barcode, excludeId)) {
    throw new Error(`Barcode "${barcode}" is already assigned to another product`);
  }
}

/** Normalize list/detail product rows to snake_case fields expected by the shop UI. */
export async function withExtras(product: Record<string, unknown>) {
  const p = product as Record<string, unknown> & {
    displayCode?: string | null;
    metalType?: string | null;
    grossWeight?: string | null;
    makingCharge?: string | null;
    makingChargeType?: string | null;
    itemTypeKey?: string | null;
  };
  let displayCode = (p.display_code ?? p.displayCode ?? null) as string | null;
  if (!String(displayCode ?? "").trim()) {
    const id = Number(p.id ?? product.id);
    if (Number.isFinite(id)) {
      const map = await getVirtualDisplayCodeMap();
      displayCode = map.get(id) ?? null;
    }
  }

  return {
    ...product,
    display_code: displayCode,
    metal_type: p.metal_type ?? p.metalType ?? "gold",
    gross_weight: p.gross_weight ?? p.grossWeight ?? null,
    making_charge: p.making_charge ?? p.makingCharge ?? "0",
    making_charge_type: p.making_charge_type ?? p.makingChargeType ?? "fixed",
    pricing_mode: (product as Record<string, unknown>).pricing_mode ?? (product as Record<string, unknown>).pricingMode ?? "metal_plus_making",
    design_price: (product as Record<string, unknown>).design_price ?? (product as Record<string, unknown>).designPrice ?? null,
    status: p.status ?? "in_stock",
    barcode: p.barcode ?? null,
    item_type_key: p.item_type_key ?? p.itemTypeKey ?? null,
    tracking_mode: (product as Record<string, unknown>).tracking_mode ?? (product as Record<string, unknown>).trackingMode ?? "labeled",
    parent_product_id: (product as Record<string, unknown>).parent_product_id ?? (product as Record<string, unknown>).parentProductId ?? null,
    variant_color: (product as Record<string, unknown>).variant_color ?? (product as Record<string, unknown>).variantColor ?? null,
    deactivated_at: (product as Record<string, unknown>).deactivated_at ?? (product as Record<string, unknown>).deactivatedAt ?? null,
  };
}
