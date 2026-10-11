import type { AppLanguage } from "@workspace/jewellery-items";
import { ACTIVE_LABEL_DESIGN } from "@/lib/labelDesignConfig";
import { prepareLabelTagContent, type ResolvedLabelLayout } from "@/lib/labelDesignLayout";
import { productBarcodeValue, type StickerProduct } from "@/lib/stickerProduct";
import { stickerQrSvg } from "@/lib/stickerQrSvg";

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Embed vendored QR SVG at print coordinates (mm). */
function embedQrSvgAt(qrSvg: string, xMm: number, yMm: number, sizeMm: number): string {
  const inner = qrSvg.replace(/^[\s\S]*?<svg[^>]*>/i, "").replace(/<\/svg>\s*$/i, "");
  return `<svg x="${xMm}" y="${yMm}" width="${sizeMm}" height="${sizeMm}" viewBox="0 0 ${sizeMm} ${sizeMm}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">${inner}</svg>`;
}

function svgSingleLineText(
  field: ResolvedLabelLayout["branding"],
  text: string,
  fontWeight: number,
): string {
  return `<text x="${field.xMm}" y="${field.yMm}" font-size="${field.fontSizeMm}mm" font-weight="${fontWeight}" font-family="Arial, Helvetica, sans-serif" dominant-baseline="hanging">${escapeXml(text)}</text>`;
}

function svgMultilineText(
  field: ResolvedLabelLayout["productName"],
  text: string,
  lineGapMm: number,
  fontWeight: number,
): string {
  const lines = text.split("\n");
  const lineAdvance = field.fontSizeMm + lineGapMm;
  const tspans = lines
    .map((line, index) => {
      const dy = index === 0 ? 0 : lineAdvance;
      return `<tspan x="${field.xMm}" dy="${dy}mm">${escapeXml(line)}</tspan>`;
    })
    .join("");
  return `<text x="${field.xMm}" y="${field.yMm}" font-size="${field.fontSizeMm}mm" font-weight="${fontWeight}" font-family="Arial, Helvetica, sans-serif" dominant-baseline="hanging">${tspans}</text>`;
}

/**
 * Build a print-coordinate SVG for the active 15×10 mm JOSH jewellery tag.
 * Independent of BLE, dtpweb, and LabelPrinterContext.
 */
export function buildLabelTagSvg(product: StickerProduct, lang: AppLanguage = "en"): string {
  const prepared = prepareLabelTagContent(product, lang, ACTIVE_LABEL_DESIGN);
  if (!prepared.ok) {
    throw new Error(prepared.errors.join("; "));
  }

  const { content, layout } = prepared;
  const design = layout.design;
  const qrSvg = stickerQrSvg(content.qrValue, layout.qr.widthMm, design.qr.errorCorrectionLevel);

  const parts = [
    svgSingleLineText(layout.branding, content.brand, layout.branding.fontWeight === "bold" ? 700 : 400),
    svgMultilineText(layout.productName, content.name, design.lineGapMm, 600),
    svgSingleLineText(layout.purity, content.purity, 400),
    svgSingleLineText(layout.weight, content.weight, 400),
    embedQrSvgAt(qrSvg, layout.qr.xMm, layout.qr.yMm, layout.qr.widthMm),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="15mm" height="10mm" viewBox="0 0 15 10">
  <rect width="15" height="10" fill="#ffffff"/>
  ${parts.join("\n  ")}
</svg>`;
}

/** Trigger browser download of the JOSH label SVG for one product. */
export function downloadLabelTagSvg(product: StickerProduct, lang: AppLanguage = "en"): void {
  const svg = buildLabelTagSvg(product, lang);
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `josh-label-${productBarcodeValue(product)}.svg`;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
