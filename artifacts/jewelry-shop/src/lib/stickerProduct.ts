import type { AppLanguage } from "@workspace/jewellery-items";
import { productDisplayName } from "@/lib/itemDisplay";
import { formatPurityValue } from "@/lib/purity";

/** Same fallback as barcodes page — does not alter stored barcodes. */
export function productBarcodeValue(product: { id: number; barcode?: string | null }): string {
  return product.barcode || `MLJ${String(product.id).padStart(8, "0")}`;
}

export function formatStickerWeight(raw: string | number | null | undefined): string {
  const n = parseFloat(String(raw ?? ""));
  if (!Number.isFinite(n)) return "—";
  const trimmed = n.toFixed(3).replace(/\.?0+$/, "");
  return `${trimmed}g`;
}

/**
 * Label CSV weight only: always exactly three decimal places (e.g. 45.87 → 45.870g).
 * Does not invent zero for missing/invalid values — returns "—" like sticker formatting.
 * Trailing zeros are intentional in the CSV text; spreadsheet apps may hide them visually.
 */
export function formatWePrintCsvWeight(raw: string | number | null | undefined): string {
  if (raw == null || String(raw).trim() === "") return "—";
  const n = Number.parseFloat(String(raw).trim());
  if (!Number.isFinite(n)) return "—";
  return `${n.toFixed(3)}g`;
}

export function stickerMetalPurityLine(
  product: {
    metal_type?: string | null;
    metalType?: string | null;
    purity?: string | null;
  },
  lang: AppLanguage,
): string {
  const metal = product.metal_type ?? product.metalType ?? "gold";
  const purity = formatPurityValue(metal, product.purity ?? "");
  return purity;
}

export function stickerProductName(
  product: Parameters<typeof productDisplayName>[0],
  lang: AppLanguage,
): string {
  return productDisplayName(product, lang);
}

export type StickerProduct = {
  id: number;
  name?: string | null;
  barcode?: string | null;
  weight?: string | number | null;
  purity?: string | null;
  metal_type?: string | null;
  metalType?: string | null;
  item_type_key?: string | null;
  itemTypeKey?: string | null;
  /** Optional Hallmark Unique ID for jewellery tag CSV. */
  huid?: string | null;
};
