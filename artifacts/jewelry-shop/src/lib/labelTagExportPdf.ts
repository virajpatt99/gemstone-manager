import type { AppLanguage } from "@workspace/jewellery-items";
import { ACTIVE_LABEL_DESIGN } from "@/lib/labelDesignConfig";
import { buildLabelTagSvg } from "@/lib/labelTagExportSvg";
import { productBarcodeValue, type StickerProduct } from "@/lib/stickerProduct";

/** Physical PDF page size — matches ACTIVE_LABEL_DESIGN without mutating it. */
export const LABEL_TAG_PDF_WIDTH_MM = ACTIVE_LABEL_DESIGN.widthMm;
export const LABEL_TAG_PDF_HEIGHT_MM = ACTIVE_LABEL_DESIGN.heightMm;

function parseSvgRoot(svgMarkup: string): SVGSVGElement {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgMarkup, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() === "parsererror") {
    throw new Error("Invalid label SVG markup");
  }
  return root as unknown as SVGSVGElement;
}

async function loadJsPdf() {
  const { jsPDF } = await import("jspdf");
  // svg2pdf.js UMD plugin registers against the jsPDF module instance.
  (globalThis as typeof globalThis & { jsPDF?: typeof jsPDF }).jsPDF = jsPDF;
  await import("svg2pdf.js");
  return jsPDF;
}

/**
 * Build a single-page PDF (15×10 mm) from the existing JOSH label SVG.
 * Vector paths via svg2pdf.js — no printer APIs.
 */
export async function buildLabelTagPdfBytes(
  product: StickerProduct,
  lang: AppLanguage = "en",
): Promise<Uint8Array> {
  const jsPDF = await loadJsPdf();
  const svgMarkup = buildLabelTagSvg(product, lang);
  const svgElement = parseSvgRoot(svgMarkup);

  const pdf = new jsPDF({
    orientation: LABEL_TAG_PDF_WIDTH_MM >= LABEL_TAG_PDF_HEIGHT_MM ? "landscape" : "portrait",
    unit: "mm",
    format: [LABEL_TAG_PDF_WIDTH_MM, LABEL_TAG_PDF_HEIGHT_MM],
    compress: true,
  });

  await pdf.svg(svgElement, {
    x: 0,
    y: 0,
    width: LABEL_TAG_PDF_WIDTH_MM,
    height: LABEL_TAG_PDF_HEIGHT_MM,
  });

  const buffer = pdf.output("arraybuffer");
  return new Uint8Array(buffer);
}

/** Download print-ready 15×10 mm PDF for WePrint/JOSH workflows. */
export async function downloadLabelTagPdf(
  product: StickerProduct,
  lang: AppLanguage = "en",
): Promise<void> {
  const bytes = await buildLabelTagPdfBytes(product, lang);
  const blob = new Blob([Uint8Array.from(bytes)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `josh-label-${productBarcodeValue(product)}.pdf`;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
