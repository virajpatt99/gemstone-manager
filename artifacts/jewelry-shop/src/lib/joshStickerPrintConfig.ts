/**
 * Backward-compatible alias for the active physical label design (15 × 10 mm).
 * Prefer labelDesignConfig.ts / ACTIVE_LABEL_DESIGN for new code.
 */
import { ACTIVE_LABEL_DESIGN } from "@/lib/labelDesignConfig";

export const JOSH_STICKER_PRINT_CONFIG = {
  tagWidthMm: ACTIVE_LABEL_DESIGN.widthMm,
  tagHeightMm: ACTIVE_LABEL_DESIGN.heightMm,
  tagPaddingMm: ACTIVE_LABEL_DESIGN.marginMm,
  qrSizeMm: ACTIVE_LABEL_DESIGN.qr.sizeMm,
  qrErrorCorrectionLevel: ACTIVE_LABEL_DESIGN.qr.errorCorrectionLevel,
  brandLabel: ACTIVE_LABEL_DESIGN.branding.text,
  fontBrandMm: ACTIVE_LABEL_DESIGN.branding.fontSizeMm,
  fontNameMm: ACTIVE_LABEL_DESIGN.productName.fontSizeMm,
  fontMetaMm: ACTIVE_LABEL_DESIGN.purity.fontSizeMm,
} as const;

export type JoshStickerPrintConfig = typeof JOSH_STICKER_PRINT_CONFIG;
