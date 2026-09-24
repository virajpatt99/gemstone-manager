import { db, productsTable } from "@workspace/db";
import { eq, and, ne, sql } from "drizzle-orm";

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

export async function withExtras(product: Record<string, unknown>) {
  const id = product.id as number;
  if (!id) return product;
  const result = await db.execute(sql`
    SELECT barcode, metal_type, item_type_key, gross_weight, making_charge, making_charge_type, status
    FROM products WHERE id = ${id}
  `);
  const row = (result.rows[0] ?? {}) as Record<string, unknown>;
  return {
    ...product,
    ...row,
    metal_type: row.metal_type ?? product.metalType ?? "gold",
    gross_weight: row.gross_weight ?? product.grossWeight ?? null,
    making_charge: row.making_charge ?? product.makingCharge ?? "0",
    making_charge_type: row.making_charge_type ?? product.makingChargeType ?? "fixed",
    status: row.status ?? product.status ?? "in_stock",
    barcode: row.barcode ?? product.barcode ?? null,
    item_type_key: row.item_type_key ?? product.itemTypeKey ?? null,
  };
}
