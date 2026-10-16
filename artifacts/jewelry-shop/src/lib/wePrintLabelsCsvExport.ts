import type { AppLanguage } from "@workspace/jewellery-items";
import { ACTIVE_LABEL_DESIGN } from "@/lib/labelDesignConfig";
import { buildLabelTagContent } from "@/lib/labelDesignLayout";
import {
  formatWePrintCsvWeight,
  productBarcodeValue,
  stickerMetalPurityLine,
  stickerProductName,
  type StickerProduct,
} from "@/lib/stickerProduct";

/** SEZNIK WePrint batch import column order (+ HUID for jewellery tags). */
export const WEPRINT_CSV_COLUMNS = [
  "Brand",
  "ItemCode",
  "ProductName",
  "Purity",
  "Weight",
  "HUID",
  "Barcode",
  "QRCode",
] as const;

export type WePrintCsvColumn = (typeof WEPRINT_CSV_COLUMNS)[number];

export type WePrintCsvRow = Record<WePrintCsvColumn, string>;

/** RFC 4180 field escaping; unquoted when safe (matches reference test CSV). */
export function escapeWePrintCsvField(value: string): string {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Stable item code for WePrint when no dedicated DB column exists.
 * Derived from item type key + product id (does not modify stored data).
 */
export function wePrintItemCode(
  product: Pick<StickerProduct, "id" | "item_type_key" | "itemTypeKey">,
): string {
  const id = product.id;
  const key = (product.item_type_key ?? product.itemTypeKey ?? "").trim();
  if (key) {
    const prefix = key.replace(/[^a-z0-9]/gi, "").slice(0, 3).toUpperCase().padEnd(3, "X");
    return `${prefix}-${String(id).padStart(3, "0")}`;
  }
  return `PRD-${String(id).padStart(3, "0")}`;
}

/** Full display name for CSV (no small-label truncation). */
export function wePrintProductName(product: StickerProduct, lang: AppLanguage): string {
  return stickerProductName(product, lang).replace(/\s+/g, " ").trim();
}

/** QR payload — same value as label print / preview (`buildLabelTagContent().qrValue`). */
export function wePrintQrPayload(product: StickerProduct, lang: AppLanguage): string {
  return buildLabelTagContent(product, lang, ACTIVE_LABEL_DESIGN).qrValue;
}

/** Saved product HUID only — never invent or borrow another item's value. */
export function wePrintHuid(product: Pick<StickerProduct, "huid">): string {
  const raw = product.huid;
  if (raw == null) return "";
  return String(raw).trim();
}

export function buildWePrintCsvRow(product: StickerProduct, lang: AppLanguage): WePrintCsvRow {
  const tag = buildLabelTagContent(product, lang, ACTIVE_LABEL_DESIGN);
  const barcode = productBarcodeValue(product);
  return {
    Brand: tag.brand,
    ItemCode: wePrintItemCode(product),
    ProductName: wePrintProductName(product, lang),
    Purity: stickerMetalPurityLine(product, lang),
    Weight: formatWePrintCsvWeight(product.weight),
    HUID: wePrintHuid(product),
    Barcode: barcode,
    QRCode: tag.qrValue,
  };
}

/** UTF-8 BOM so Excel on Windows detects Unicode; WePrint/import tools typically ignore it. */
export const WEPRINT_CSV_UTF8_BOM = "\uFEFF";

export function buildWePrintLabelsCsv(products: StickerProduct[], lang: AppLanguage): string {
  const header = WEPRINT_CSV_COLUMNS.join(",");
  const lines = products.map((product) => {
    const row = buildWePrintCsvRow(product, lang);
    return WEPRINT_CSV_COLUMNS.map((col) => escapeWePrintCsvField(row[col])).join(",");
  });
  return `${[header, ...lines].join("\n")}\n`;
}

/** File payload for download: UTF-8 body + leading BOM (Excel); row text unchanged. */
export function buildWePrintLabelsCsvFileContent(products: StickerProduct[], lang: AppLanguage): string {
  return `${WEPRINT_CSV_UTF8_BOM}${buildWePrintLabelsCsv(products, lang)}`;
}

/** Strip BOM when parsing exported file text (e.g. tests). */
export function stripWePrintCsvUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Read ProductName from a single data row (Brand,ItemCode,ProductName,…).
 * Supports quoted fields; used for tests only.
 */
export function parseWePrintCsvProductNameFromDataRow(line: string): string {
  const fields: string[] = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === '"') {
      i += 1;
      let value = "";
      while (i < line.length) {
        if (line[i] === '"') {
          if (line[i + 1] === '"') {
            value += '"';
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        value += line[i];
        i += 1;
      }
      fields.push(value);
      if (line[i] === ",") i += 1;
      continue;
    }
    const comma = line.indexOf(",", i);
    if (comma === -1) {
      fields.push(line.slice(i));
      break;
    }
    fields.push(line.slice(i, comma));
    i = comma + 1;
  }
  return fields[2] ?? "";
}

export function formatWePrintCsvFilename(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `MLJ_WePrint_Labels_${y}-${m}-${d}.csv`;
}

/** Browser download — UTF-8 with BOM for Excel; Unicode in ProductName is unchanged. */
export function downloadWePrintLabelsCsv(products: StickerProduct[], lang: AppLanguage): void {
  if (products.length === 0) return;
  const csv = buildWePrintLabelsCsvFileContent(products, lang);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = formatWePrintCsvFilename();
  link.click();
  URL.revokeObjectURL(url);
}
