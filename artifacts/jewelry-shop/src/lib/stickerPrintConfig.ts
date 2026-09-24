/**
 * Jewellery sticker print layout — adjust these after physical testing (HP Smart Tank 585).
 * Horizontal tag: text left, compact QR right. All dimensions in millimetres unless noted.
 */
export const STICKER_PRINT_CONFIG = {
  /** Physical width of one horizontal sticker */
  stickerWidthMm: 32,
  /** Physical height of one horizontal sticker */
  stickerHeightMm: 12,
  /** Inner padding inside each sticker */
  stickerPaddingMm: 0.7,
  /** Horizontal/vertical gap between stickers on the sheet */
  gapMm: 2,
  /** Page margins (printable inset from A4 edge) */
  pageMarginMm: 5,
  /** A4 sheet size */
  pageWidthMm: 210,
  pageHeightMm: 297,
  /** Square QR size (width = height) — minimum scannable; increase if scan fails */
  qrSizeMm: 9,
  /**
   * QR error correction: L (~7%) keeps modules largest for tiny labels.
   * Use M only if scan reliability suffers on worn prints.
   */
  qrErrorCorrectionLevel: "L" as "L" | "M" | "Q" | "H",
  /** Brand line on sticker */
  brandLabel: "MLJ",
  /** Typography (mm) — reduce if long names wrap too much */
  fontBrandMm: 2.4,
  fontNameMm: 2.0,
  fontMetaMm: 1.75,
} as const;

export type StickerPrintConfig = typeof STICKER_PRINT_CONFIG;

export function stickersPerPage(cfg: StickerPrintConfig = STICKER_PRINT_CONFIG) {
  const innerW = cfg.pageWidthMm - cfg.pageMarginMm * 2;
  const innerH = cfg.pageHeightMm - cfg.pageMarginMm * 2;
  const cellW = cfg.stickerWidthMm + cfg.gapMm;
  const cellH = cfg.stickerHeightMm + cfg.gapMm;
  const cols = Math.max(1, Math.floor((innerW + cfg.gapMm) / cellW));
  const rows = Math.max(1, Math.floor((innerH + cfg.gapMm) / cellH));
  return { cols, rows, perPage: cols * rows, innerW, innerH, cellW, cellH };
}

export function paginateStickers<T>(items: T[], perPage: number): T[][] {
  if (perPage <= 0) return [];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) {
    pages.push(items.slice(i, i + perPage));
  }
  return pages.length ? pages : [[]];
}
