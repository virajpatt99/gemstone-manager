/**
 * SEZNIK JOSH (LD0801) thermal tag — printable artwork area only.
 * Physical roll may differ; target 15 × 10 mm landscape for first hardware test.
 */
export const JOSH_STICKER_PRINT_CONFIG = {
  /** Printable width (landscape) */
  tagWidthMm: 15,
  /** Printable height */
  tagHeightMm: 10,
  /** Inner padding */
  tagPaddingMm: 0.35,
  /** Square QR — fits within 10 mm height beside text */
  qrSizeMm: 7,
  qrErrorCorrectionLevel: "L" as "L" | "M" | "Q" | "H",
  brandLabel: "MLJ",
  fontBrandMm: 1.7,
  fontNameMm: 1.35,
  fontMetaMm: 1.15,
} as const;

export type JoshStickerPrintConfig = typeof JOSH_STICKER_PRINT_CONFIG;

/** Print CSS for browser/Windows output — one 15×10 mm page per tag. */
export function joshStickerPrintStyles(cfg: JoshStickerPrintConfig = JOSH_STICKER_PRINT_CONFIG): string {
  return `
  @page { size: ${cfg.tagWidthMm}mm ${cfg.tagHeightMm}mm landscape; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body {
    margin: 0;
    padding: 0;
    width: ${cfg.tagWidthMm}mm;
    height: ${cfg.tagHeightMm}mm;
    background: #fff;
  }
  .josh-tag-page {
    width: ${cfg.tagWidthMm}mm;
    height: ${cfg.tagHeightMm}mm;
    overflow: hidden;
    page-break-inside: avoid;
    break-inside: avoid;
    page-break-after: always;
    break-after: page;
  }
  .josh-tag-page:last-child {
    page-break-after: avoid;
    break-after: avoid;
  }
  .josh-jewellery-sticker {
    width: ${cfg.tagWidthMm}mm;
    height: ${cfg.tagHeightMm}mm;
    overflow: hidden;
    display: flex;
    flex-direction: row;
    align-items: stretch;
  }
  svg { display: block; shape-rendering: crispEdges; }
`.trim();
}
