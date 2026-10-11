import type { AppLanguage } from "@workspace/jewellery-items";
import {
  ACTIVE_LABEL_DESIGN,
  type LabelDesignConfig,
} from "@/lib/labelDesignConfig";
import {
  formatStickerWeight,
  productBarcodeValue,
  stickerMetalPurityLine,
  stickerProductName,
  type StickerProduct,
} from "@/lib/stickerProduct";

export type LabelTagContent = {
  brand: string;
  name: string;
  purity: string;
  weight: string;
  qrValue: string;
};

export type ResolvedTextField = {
  xMm: number;
  yMm: number;
  widthMm: number;
  fontSizeMm: number;
  fontWeight?: "normal" | "bold";
  maxLines?: number;
  autoWrap?: boolean;
};

export type ResolvedLabelLayout = {
  design: LabelDesignConfig;
  widthMm: number;
  heightMm: number;
  marginMm: number;
  orientation: LabelDesignConfig["orientation"];
  textColumnWidthMm: number;
  qr: { xMm: number; yMm: number; widthMm: number; heightMm: number };
  branding: ResolvedTextField;
  productName: ResolvedTextField;
  purity: ResolvedTextField;
  weight: ResolvedTextField;
};

export type LabelLayoutValidationResult =
  | { ok: true }
  | { ok: false; errors: string[] };

/** lpapi-ble draw APIs accept millimetres directly — no CSS-pixel conversion. */
export const LPAPI_USES_MILLIMETRES = true;

export function resolveLabelLayout(
  design: LabelDesignConfig = ACTIVE_LABEL_DESIGN,
): ResolvedLabelLayout {
  const innerWidth = design.widthMm - design.marginMm * 2;
  const innerHeight = design.heightMm - design.marginMm * 2;
  const textColumnWidthMm = innerWidth - design.qr.sizeMm - design.columnGapMm;
  const qrXmm = design.marginMm + textColumnWidthMm + design.columnGapMm;
  const qrYmm = design.marginMm + (innerHeight - design.qr.sizeMm) / 2;

  const brandY = design.marginMm;
  const nameY = brandY + design.branding.fontSizeMm + design.lineGapMm;
  const purityY = nameY + design.productName.fontSizeMm * design.productName.maxLines + design.lineGapMm;
  const weightY = purityY + design.purity.fontSizeMm + design.lineGapMm;

  const textX = design.marginMm;

  return {
    design,
    widthMm: design.widthMm,
    heightMm: design.heightMm,
    marginMm: design.marginMm,
    orientation: design.orientation,
    textColumnWidthMm,
    qr: {
      xMm: qrXmm,
      yMm: qrYmm,
      widthMm: design.qr.sizeMm,
      heightMm: design.qr.sizeMm,
    },
    branding: {
      xMm: textX,
      yMm: brandY,
      widthMm: textColumnWidthMm,
      fontSizeMm: design.branding.fontSizeMm,
      fontWeight: design.branding.fontWeight,
      maxLines: 1,
      autoWrap: false,
    },
    productName: {
      xMm: textX,
      yMm: nameY,
      widthMm: textColumnWidthMm,
      fontSizeMm: design.productName.fontSizeMm,
      maxLines: design.productName.maxLines,
      autoWrap: true,
    },
    purity: {
      xMm: textX,
      yMm: purityY,
      widthMm: textColumnWidthMm,
      fontSizeMm: design.purity.fontSizeMm,
      maxLines: 1,
      autoWrap: false,
    },
    weight: {
      xMm: textX,
      yMm: weightY,
      widthMm: textColumnWidthMm,
      fontSizeMm: design.weight.fontSizeMm,
      maxLines: 1,
      autoWrap: false,
    },
  };
}

function withinBounds(
  x: number,
  y: number,
  w: number,
  h: number,
  labelW: number,
  labelH: number,
): boolean {
  return x >= 0 && y >= 0 && x + w <= labelW + 0.01 && y + h <= labelH + 0.01;
}

export function validateLabelDesign(design: LabelDesignConfig): LabelLayoutValidationResult {
  const errors: string[] = [];
  if (design.widthMm <= 0) errors.push("widthMm must be > 0");
  if (design.heightMm <= 0) errors.push("heightMm must be > 0");
  if (design.marginMm < 0) errors.push("marginMm must be >= 0");
  if (design.qr.sizeMm <= 0) errors.push("qr.sizeMm must be > 0");
  if (design.marginMm * 2 >= design.widthMm) errors.push("horizontal margins exceed label width");
  if (design.marginMm * 2 >= design.heightMm) errors.push("vertical margins exceed label height");
  return errors.length ? { ok: false, errors } : { ok: true };
}

export function validateLabelLayout(layout: ResolvedLabelLayout): LabelLayoutValidationResult {
  const designCheck = validateLabelDesign(layout.design);
  if (!designCheck.ok) return designCheck;

  const errors: string[] = [];
  const { widthMm, heightMm, qr, branding, productName, purity, weight } = layout;

  if (qr.xMm + qr.widthMm > widthMm) errors.push("QR exceeds label width");
  if (qr.yMm + qr.heightMm > heightMm) errors.push("QR exceeds label height");

  const fields = [
    ["branding", branding, layout.design.branding.fontSizeMm],
    ["productName", productName, layout.design.productName.fontSizeMm * layout.design.productName.maxLines],
    ["purity", purity, layout.design.purity.fontSizeMm],
    ["weight", weight, layout.design.weight.fontSizeMm],
  ] as const;

  for (const [name, field, h] of fields) {
    if (field.xMm < 0 || field.yMm < 0) errors.push(`${name} has negative coordinates`);
    if (!withinBounds(field.xMm, field.yMm, field.widthMm, h, widthMm, heightMm)) {
      errors.push(`${name} exceeds printable bounds`);
    }
    if (field.xMm + field.widthMm > qr.xMm + 0.05) {
      errors.push(`${name} overlaps QR region`);
    }
  }

  return errors.length ? { ok: false, errors } : { ok: true };
}

/** Rough char capacity from mm width and font height — shared by preview truncation and print prep. */
export function estimateCharsPerLine(widthMm: number, fontSizeMm: number): number {
  return Math.max(3, Math.floor(widthMm / fontSizeMm * 1.15));
}

export function fitLabelText(text: string, widthMm: number, fontSizeMm: number, maxLines: number): string {
  const perLine = estimateCharsPerLine(widthMm, fontSizeMm);
  const trimmed = text.trim();
  if (maxLines <= 1) {
    return trimmed.length > perLine ? `${trimmed.slice(0, perLine - 1)}…` : trimmed;
  }

  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= perLine) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word.length > perLine ? `${word.slice(0, perLine - 1)}…` : word;
    if (lines.length >= maxLines) break;
  }
  if (lines.length < maxLines && current) lines.push(current);

  if (lines.length > maxLines) {
    const last = lines[maxLines - 1];
    lines.length = maxLines;
    lines[maxLines - 1] = last.length > perLine ? `${last.slice(0, perLine - 1)}…` : last;
  }

  return lines.join("\n");
}

export function buildLabelTagContent(
  product: StickerProduct,
  lang: AppLanguage,
  design: LabelDesignConfig = ACTIVE_LABEL_DESIGN,
  layout: ResolvedLabelLayout = resolveLabelLayout(design),
): LabelTagContent {
  const rawName = stickerProductName(product, lang);
  return {
    brand: design.branding.text,
    name: fitLabelText(rawName, layout.productName.widthMm, layout.productName.fontSizeMm, design.productName.maxLines),
    purity: stickerMetalPurityLine(product, lang),
    weight: formatStickerWeight(product.weight),
    qrValue: productBarcodeValue(product),
  };
}

export function prepareLabelTagContent(
  product: StickerProduct,
  lang: AppLanguage,
  design: LabelDesignConfig = ACTIVE_LABEL_DESIGN,
): { ok: true; content: LabelTagContent; layout: ResolvedLabelLayout } | { ok: false; errors: string[] } {
  const layout = resolveLabelLayout(design);
  const validation = validateLabelLayout(layout);
  if (!validation.ok) return validation;
  const content = buildLabelTagContent(product, lang, design, layout);
  return { ok: true, content, layout };
}
