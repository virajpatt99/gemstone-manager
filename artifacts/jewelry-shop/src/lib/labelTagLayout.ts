/** Backward-compatible helpers — prefer labelDesignLayout.ts for new code. */
export {
  buildLabelTagContent,
  resolveLabelLayout,
  type LabelTagContent,
  type ResolvedLabelLayout,
} from "@/lib/labelDesignLayout";

import { resolveLabelLayout } from "@/lib/labelDesignLayout";

/** Legacy layout shape used by tests and older imports. */
export type LabelTagLayout = {
  tagWidthMm: number;
  tagHeightMm: number;
  paddingMm: number;
  qrSizeMm: number;
  textColumnWidthMm: number;
  qrXmm: number;
  qrYmm: number;
  lineGapMm: number;
  fontBrandMm: number;
  fontNameMm: number;
  fontMetaMm: number;
};

export function getLabelTagLayout(): LabelTagLayout {
  const r = resolveLabelLayout();
  return {
    tagWidthMm: r.widthMm,
    tagHeightMm: r.heightMm,
    paddingMm: r.marginMm,
    qrSizeMm: r.qr.widthMm,
    textColumnWidthMm: r.textColumnWidthMm,
    qrXmm: r.qr.xMm,
    qrYmm: r.qr.yMm,
    lineGapMm: r.design.lineGapMm,
    fontBrandMm: r.design.branding.fontSizeMm,
    fontNameMm: r.design.productName.fontSizeMm,
    fontMetaMm: r.design.purity.fontSizeMm,
  };
}

export function getLabelTagTextLines(layout: LabelTagLayout) {
  const resolved = resolveLabelLayout();
  return {
    brandY: resolved.branding.yMm,
    nameY: resolved.productName.yMm,
    purityY: resolved.purity.yMm,
    weightY: resolved.weight.yMm,
  };
}
