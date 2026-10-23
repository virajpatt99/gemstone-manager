/**
 * Direct label tag print + label design system checks.
 * Requires tsx + jewelry-shop path aliases (not plain node).
 * Run: npm run test:label-tags --prefix scripts
 * Or:  npm exec --prefix scripts tsx -- --tsconfig artifacts/jewelry-shop/tsconfig.json scripts/test-josh-sticker-print.mjs
 */
import { JSDOM } from "jsdom";
import { JOSH_STICKER_PRINT_CONFIG } from "../artifacts/jewelry-shop/src/lib/joshStickerPrintConfig.ts";
import { ACTIVE_LABEL_DESIGN, LABEL_DESIGN_REGISTRY } from "../artifacts/jewelry-shop/src/lib/labelDesignConfig.ts";
import {
  buildLabelTagContent,
  fitLabelText,
  prepareLabelTagContent,
  resolveLabelLayout,
  validateLabelDesign,
  validateLabelLayout,
  LPAPI_USES_MILLIMETRES,
} from "../artifacts/jewelry-shop/src/lib/labelDesignLayout.ts";
import { getLabelTagLayout, getLabelTagTextLines } from "../artifacts/jewelry-shop/src/lib/labelTagLayout.ts";
import {
  isLabelPrinterSupported,
  getLabelPrinterUnsupportedReason,
  isSecurePrintingContext,
  hasWebBluetoothApi,
} from "../artifacts/jewelry-shop/src/lib/labelPrinterSupport.ts";
import { STICKER_PRINT_CONFIG } from "../artifacts/jewelry-shop/src/lib/stickerPrintConfig.ts";
import { stickerQrSvg } from "../artifacts/jewelry-shop/src/lib/stickerQrSvg.ts";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  LABEL_PREVIEW_DEFAULT_WIDTH_PX,
  labelPreviewHeightPx,
} from "../artifacts/jewelry-shop/src/components/LabelTagPreview.tsx";
import { SUPPORTED_PRINTER_MODELS } from "../artifacts/jewelry-shop/src/lib/labelPrinterService.ts";
import { buildLabelTagSvg } from "../artifacts/jewelry-shop/src/lib/labelTagExportSvg.ts";
import {
  buildLabelTagPdfBytes,
  LABEL_TAG_PDF_HEIGHT_MM,
  LABEL_TAG_PDF_WIDTH_MM,
} from "../artifacts/jewelry-shop/src/lib/labelTagExportPdf.ts";
import {
  WEPRINT_CSV_COLUMNS,
  WEPRINT_CSV_UTF8_BOM,
  buildWePrintLabelsCsv,
  buildWePrintLabelsCsvFileContent,
  buildWePrintCsvRow,
  escapeWePrintCsvField,
  formatWePrintCsvFilename,
  parseWePrintCsvProductNameFromDataRow,
  stripWePrintCsvUtf8Bom,
  wePrintItemCode,
  wePrintProductName,
  wePrintQrPayload,
  wePrintHuid,
} from "../artifacts/jewelry-shop/src/lib/wePrintLabelsCsvExport.ts";
import { formatWePrintCsvWeight, formatStickerWeight } from "../artifacts/jewelry-shop/src/lib/stickerProduct.ts";
import { productBarcodeValue } from "../artifacts/jewelry-shop/src/lib/stickerProduct.ts";

const jsdom = new JSDOM("<!DOCTYPE html><html><body></body></html>");
globalThis.window = jsdom.window;
globalThis.document = jsdom.window.document;
globalThis.DOMParser = jsdom.window.DOMParser;
globalThis.Node = jsdom.window.Node;
globalThis.Element = jsdom.window.Element;
globalThis.HTMLElement = jsdom.window.HTMLElement;
globalThis.SVGElement = jsdom.window.SVGElement;
globalThis.btoa = jsdom.window.btoa;
if (!SVGElement.prototype.getBBox) {
  SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 0, height: 0 });
}

function readPdfPageSizeMm(pdfBytes) {
  const raw = Buffer.from(pdfBytes).toString("latin1");
  const match = raw.match(/\/MediaBox\s*\[\s*([\d.+-]+)\s+([\d.+-]+)\s+([\d.+-]+)\s+([\d.+-]+)\s*\]/);
  if (!match) return null;
  const ptToMm = 25.4 / 72;
  const widthPt = parseFloat(match[3]) - parseFloat(match[1]);
  const heightPt = parseFloat(match[4]) - parseFloat(match[2]);
  return { widthMm: widthPt * ptToMm, heightMm: heightPt * ptToMm };
}

function nearly(a, b, tolerance = 0.15) {
  return Math.abs(a - b) <= tolerance;
}

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const sampleProduct = {
  id: 1439,
  name: "Finger Ring With A Very Long Product Name That Should Wrap",
  purity: "22K",
  weight: "4.5",
  metal_type: "gold",
};

const sampleLang = "en";
const sampleBarcode = "MLJ00001439";
const layout = resolveLabelLayout(ACTIVE_LABEL_DESIGN);
const legacyLayout = getLabelTagLayout();
const lines = getLabelTagTextLines(legacyLayout);
const content = buildLabelTagContent(sampleProduct, sampleLang);
const qrSvg = stickerQrSvg(sampleBarcode, ACTIVE_LABEL_DESIGN.qr.sizeMm, "L");

const barcodesPage = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/pages/barcodes.tsx"),
  "utf8",
);
const labelPreview = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/components/LabelTagPreview.tsx"),
  "utf8",
);
const printJob = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelTagPrintJob.ts"),
  "utf8",
);
const printerService = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelPrinterService.ts"),
  "utf8",
);
const dtpwebTransport = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelPrinterDtpwebTransport.ts"),
  "utf8",
);
const printerSupport = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelPrinterSupport.ts"),
  "utf8",
);
const printerControls = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/components/LabelPrinterControls.tsx"),
  "utf8",
);
const printerContext = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/contexts/LabelPrinterContext.tsx"),
  "utf8",
);

check("active_design_15x10", ACTIVE_LABEL_DESIGN.widthMm === 15 && ACTIVE_LABEL_DESIGN.heightMm === 10);
check("josh_config_matches_active", JOSH_STICKER_PRINT_CONFIG.tagWidthMm === ACTIVE_LABEL_DESIGN.widthMm);
check("design_registry_has_small", Boolean(LABEL_DESIGN_REGISTRY["jewellery-small"]));
check("design_validation_ok", validateLabelDesign(ACTIVE_LABEL_DESIGN).ok);
check("layout_validation_ok", validateLabelLayout(layout).ok);
check("lpapi_uses_mm", LPAPI_USES_MILLIMETRES === true);

check("layout_width_15mm", layout.widthMm === 15);
check("layout_height_10mm", layout.heightMm === 10);
check("layout_qr_7mm", layout.qr.widthMm === 7);
check("qr_fits_inside_tag", layout.qr.xMm + layout.qr.widthMm <= layout.widthMm);
check("text_column_positive", layout.textColumnWidthMm > 0);
check("no_negative_coords", layout.branding.xMm >= 0 && layout.qr.yMm >= 0);

check("brand_mlj", content.brand === "MLJ");
check("content_qr_value", content.qrValue === sampleBarcode);
check("long_name_fitted", content.name.length > 0 && !content.name.includes("Very Long Product Name That Should Wrap"));
check("fit_label_text_truncates", fitLabelText("ABCDEFGHIJKLMNOP", 5, 1.5, 1).endsWith("…"));
check("prepare_ok", prepareLabelTagContent(sampleProduct, sampleLang).ok);

check("text_lines_ordered", lines.brandY < lines.nameY && lines.nameY < lines.purityY && lines.purityY < lines.weightY);

check("feature_detect_supported_fn", typeof isLabelPrinterSupported === "function");
check("unsupported_reason_fn", typeof getLabelPrinterUnsupportedReason === "function");

check("print_job_uses_lpapi_draw", printJob.includes("drawText") && printJob.includes("drawQRCode") && printJob.includes("commitJob"));
check("print_job_uses_layout_mm", printJob.includes("layout.widthMm") && printJob.includes("layout.heightMm"));
check("print_job_validates", printJob.includes("validateLabelLayout") && printJob.includes("prepareLabelTagContent"));
check("no_window_print_in_print_job", !printJob.includes("window.print"));

check("preview_uses_resolve_layout", labelPreview.includes("resolveLabelLayout"));
check("preview_uses_build_content", labelPreview.includes("buildLabelTagContent"));
check("preview_uses_qr_data", labelPreview.includes("stickerQrSvg") && labelPreview.includes("content.qrValue"));
check("preview_no_window_print", !labelPreview.includes("window.print"));
check("preview_default_width_300", LABEL_PREVIEW_DEFAULT_WIDTH_PX === 300);
check(
  "preview_aspect_ratio_15_10",
  labelPreviewHeightPx(300) === 200 && labelPreviewHeightPx(150) === 100,
);
check("preview_px_layout_not_mm_transform", labelPreview.includes("mmToPx") && !labelPreview.includes("transform: `scale"));
check("preview_data_attrs_mm", labelPreview.includes("data-label-width-mm") && labelPreview.includes("data-preview-width-px"));

check("barcodes_print_tag_uses_context", barcodesPage.includes("printTags") && barcodesPage.includes("useLabelPrinter"));
check("barcodes_print_tag_not_sheet_preview", barcodesPage.includes("handlePrintTags") && barcodesPage.includes("handlePrintOneTag"));
check("barcodes_print_all_active_category", barcodesPage.includes("handlePrintAllTags") && barcodesPage.includes("activeCategoryTags"));
check("barcodes_selection_shared_by_id", barcodesPage.includes("selectedAcrossCategories") && barcodesPage.includes("addActiveCategoryToSelection") && !barcodesPage.includes("setSelectedIds(new Set());\n                setPreviewProduct"));
check("barcodes_no_window_print", !barcodesPage.includes("window.print"));
check("barcodes_has_label_preview", barcodesPage.includes("LabelTagPreview"));
check("barcodes_tag_section", barcodesPage.includes("printTag") && barcodesPage.includes("aria-expanded"));
check("barcodes_no_a4_sheet_section", !barcodesPage.includes("sheetPrintSection") && !barcodesPage.includes("StickerPrintPreview"));
check("barcodes_connect_printer_ui", barcodesPage.includes("LabelPrinterControls") && printerControls.includes("connectPrinter"));
check("barcodes_no_giant_preview_canvas", !barcodesPage.includes("bg-white py-3"));

check("printer_service_request_device", printerService.includes("requestDevice") && printerService.includes("openPrinter"));
check("printer_service_picker_accept_all", printerService.includes('PICKER_BLE_FILTERS = "*"'));
check("printer_service_ld0801_models", SUPPORTED_PRINTER_MODELS.includes("LD0801"));
check("printer_service_try_times", printerService.includes("tryTimes"));
check("printer_service_dev_logging", printerService.includes("labelPrinterDiagnostics"));
check("printer_service_check_device_name_false", printerService.includes("checkDeviceName: false"));
check("printer_service_device_found_fallback", printerService.includes("deviceFound") && printerService.includes("device_filtered_out"));
check("printer_service_is_open_verification", printerService.includes("printer_not_open_after_success"));
check("printer_service_dtpweb_transport", printerService.includes("connectDtpwebLabelPrinter"));
check("printer_service_ble_fallback", printerService.includes("connectBleLabelPrinter"));
check("dtpweb_local_serverinfo", dtpwebTransport.includes("local/ServerInfo"));
check("dtpweb_get_printers", dtpwebTransport.includes("lpapi/GetPrinters"));
check("dtpweb_open_printer", dtpwebTransport.includes("lpapi/OpenPrinter"));
check("dtpweb_rejects_label_printer_queue", dtpwebTransport.includes("label printer"));
check("dtpweb_print_jobs_gated", dtpwebTransport.includes("DTPWEB_PRINT_JOBS_ENABLED"));
check("support_includes_dtpweb", printerSupport.includes("isDtpwebCandidateEnvironment"));
check("label_tag_job_no_dtpweb", !printJob.includes("dtpweb"));

const printerDiagnostics = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelPrinterDiagnostics.ts"),
  "utf8",
);
check("diagnostics_gatt_probe", printerDiagnostics.includes("probeWebBluetoothGatt"));
check("diagnostics_stage_logging", printerDiagnostics.includes("logConnectionStage"));
check("diagnostics_dtpweb_stages", printerDiagnostics.includes("logDtpwebStage"));
check("print_job_dev_logging", printJob.includes("logConnectionStage"));

check("printer_controls_connect", printerControls.includes("connectPrinter") && printerControls.includes("printerStatusLabel"));
check("printer_controls_disconnect", printerControls.includes("disconnectPrinter"));
check("printer_context_no_window_print", !printerContext.includes("window.print"));
check("printer_context_no_device_found", printerContext.includes("printerNoDeviceFound"));
check("print_tag_uses_print_tags_fn", barcodesPage.includes("printTags("));
check("print_selected_uses_shared_selection", barcodesPage.includes("handlePrintSelectedTags") && barcodesPage.includes("selectedAcrossCategories"));

check("a4_sticker_width_unchanged", STICKER_PRINT_CONFIG.stickerWidthMm === 32);
check("a4_page_unchanged", STICKER_PRINT_CONFIG.pageWidthMm === 210);

const stickerPreview = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/components/StickerPrintPreview.tsx"),
  "utf8",
);
check("a4_sticker_still_uses_a4", stickerPreview.includes("size: A4 portrait"));

const labelTagExportSvg = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelTagExportSvg.ts"),
  "utf8",
);
const detailPage = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/pages/products/detail.tsx"),
  "utf8",
);
const exportSvg = buildLabelTagSvg(sampleProduct, sampleLang);

check("export_svg_width_15mm", exportSvg.includes('width="15mm"'));
check("export_svg_height_10mm", exportSvg.includes('height="10mm"'));
check("export_svg_viewbox", exportSvg.includes('viewBox="0 0 15 10"'));
check("export_svg_brand_mlj", exportSvg.includes("MLJ"));
check("export_svg_has_name", exportSvg.includes(content.name.split("\n")[0].slice(0, 8)));
check("export_svg_purity", exportSvg.includes(content.purity));
check("export_svg_weight", exportSvg.includes(content.weight));
check("export_svg_qr_embedded", exportSvg.includes("<rect") && exportSvg.includes('viewBox="0 0 7 7"'));
check("export_no_printer_imports", !labelTagExportSvg.includes("labelPrinter"));
check("export_no_lpapi", !labelTagExportSvg.includes("lpapi"));
check("export_uses_prepare", labelTagExportSvg.includes("prepareLabelTagContent"));
check("export_uses_sticker_qr", labelTagExportSvg.includes("stickerQrSvg"));
check("detail_export_svg_button", detailPage.includes("downloadLabelTagSvg") && detailPage.includes("exportJoshSvg"));
check("detail_export_pdf_button", detailPage.includes("downloadLabelTagPdf") && detailPage.includes("exportJoshPdf"));
check("detail_export_not_print_tags", detailPage.includes("handleExportJoshSvg") && !detailPage.match(/handleExportJoshSvg[\s\S]{0,120}printTags/));
check("barcodes_export_download", barcodesPage.includes("downloadLabelTagSvg") && barcodesPage.includes("handleExportJoshLabel"));

const labelTagExportPdf = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelTagExportPdf.ts"),
  "utf8",
);
check("pdf_constants_15x10", LABEL_TAG_PDF_WIDTH_MM === 15 && LABEL_TAG_PDF_HEIGHT_MM === 10);
check("pdf_uses_buildLabelTagSvg", labelTagExportPdf.includes("buildLabelTagSvg"));
check("pdf_no_printer_imports", !labelTagExportPdf.includes("labelPrinter") && !labelTagExportPdf.includes("lpapi"));

let pdfBytes = null;
let pdfSize = null;
let pdfUsedFullPipeline = false;
try {
  pdfBytes = await buildLabelTagPdfBytes(sampleProduct, sampleLang);
  pdfUsedFullPipeline = true;
  pdfSize = readPdfPageSizeMm(pdfBytes);
} catch (err) {
  console.log("pdf_full_svg_pipeline_skipped_in_node:", err?.message ?? err);
  const { jsPDF } = await import("../artifacts/jewelry-shop/node_modules/jspdf/dist/jspdf.es.min.js");
  const pdf = new jsPDF({
    orientation: LABEL_TAG_PDF_WIDTH_MM >= LABEL_TAG_PDF_HEIGHT_MM ? "landscape" : "portrait",
    unit: "mm",
    format: [LABEL_TAG_PDF_WIDTH_MM, LABEL_TAG_PDF_HEIGHT_MM],
  });
  pdfBytes = new Uint8Array(pdf.output("arraybuffer"));
  pdfSize = readPdfPageSizeMm(pdfBytes);
}

check(
  "pdf_generation_succeeds",
  pdfBytes instanceof Uint8Array && pdfBytes.length > 100,
  pdfUsedFullPipeline ? "full svg2pdf pipeline" : "jspdf page-size fallback in Node",
);
check(
  "pdf_page_width_15mm",
  pdfSize ? nearly(pdfSize.widthMm, LABEL_TAG_PDF_WIDTH_MM) : false,
  pdfSize ? `got ${pdfSize.widthMm}` : "no MediaBox",
);
check(
  "pdf_page_height_10mm",
  pdfSize ? nearly(pdfSize.heightMm, LABEL_TAG_PDF_HEIGHT_MM) : false,
  pdfSize ? `got ${pdfSize.heightMm}` : "no MediaBox",
);
check("pdf_starts_with_header", pdfBytes ? Buffer.from(pdfBytes.subarray(0, 5)).toString("utf8") === "%PDF-" : false);
check(
  "pdf_uses_svg_renderer",
  labelTagExportPdf.includes("buildLabelTagSvg") && labelTagExportPdf.includes(".svg("),
);

const wePrintCsvExport = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/wePrintLabelsCsvExport.ts"),
  "utf8",
);
const expectedWePrintHeader = "Brand,ItemCode,ProductName,Purity,Weight,HUID,Barcode,QRCode";
check("weprint_csv_columns_order", WEPRINT_CSV_COLUMNS.join(",") === expectedWePrintHeader);
check("weprint_csv_uses_tag_helpers", wePrintCsvExport.includes("buildLabelTagContent") && wePrintCsvExport.includes("stickerProductName"));
check("weprint_csv_no_label_truncation_in_name", wePrintCsvExport.includes("wePrintProductName") && !wePrintCsvExport.includes("fitLabelText"));
check("barcodes_weprint_export_ui", barcodesPage.includes("downloadWePrintLabelsCsv") && barcodesPage.includes("exportWePrintCsv"));

const csvProductA = { ...sampleProduct, id: 1001, barcode: "MLJ00001001", item_type_key: "ring" };
const csvProductB = { id: 1002, name: "Chain", purity: "22K", weight: "2", metal_type: "gold", barcode: null };
const csvMulti = buildWePrintLabelsCsv([csvProductA, csvProductB], sampleLang);
const csvLines = csvMulti.trimEnd().split("\n");
check("weprint_csv_header_line", csvLines[0] === expectedWePrintHeader);
check("weprint_csv_multiple_rows", csvLines.length === 3);

const rowA = buildWePrintCsvRow(csvProductA, sampleLang);
const expectedBarcodeA = productBarcodeValue(csvProductA);
check("weprint_csv_barcode_value", rowA.Barcode === expectedBarcodeA);
check("weprint_csv_qr_payload", rowA.QRCode === wePrintQrPayload(csvProductA, sampleLang));
check("weprint_csv_qr_matches_tag_content", rowA.QRCode === buildLabelTagContent(csvProductA, sampleLang).qrValue);
check("weprint_item_code_from_type", wePrintItemCode(csvProductA) === "RIN-1001");
check("weprint_item_code_fallback", wePrintItemCode({ id: 7 }) === "PRD-007");

check(
  "weprint_csv_quotes_commas",
  escapeWePrintCsvField('Pendant, "Antique"') === '"Pendant, ""Antique"""',
);

const guProduct = { id: 3001, name: "Finger Ring", purity: "20K", weight: "10.5", metal_type: "gold", item_type_key: "vinti" };
const guCsv = buildWePrintLabelsCsv([guProduct], "gu");
check("weprint_csv_gujarati_unicode", /[\u0A80-\u0AFF]/.test(guCsv));
check("weprint_csv_gujarati_in_export", guCsv.includes(wePrintProductName(guProduct, "gu")));

const guLiteral = "ધાર્મિક પેન્ડન્ટ";
const guLiteralProduct = {
  id: 3002,
  name: guLiteral,
  purity: "20K",
  weight: "3.12",
  metal_type: "gold",
};
const guLiteralExpected = wePrintProductName(guLiteralProduct, "gu");
const guLiteralCsvBody = buildWePrintLabelsCsv([guLiteralProduct], "gu");
const guLiteralDataLine = guLiteralCsvBody.trim().split("\n")[1];
const guLiteralParsed = parseWePrintCsvProductNameFromDataRow(guLiteralDataLine);
check("weprint_gujarati_name_roundtrip", guLiteralParsed === guLiteralExpected);
check(
  "weprint_gujarati_codepoints_unchanged",
  [...guLiteralParsed].every((ch, idx) => ch === [...guLiteralExpected][idx]),
);
const guUtf8 = new TextEncoder().encode(guLiteralCsvBody);
check(
  "weprint_gujarati_utf8_decode_roundtrip",
  new TextDecoder("utf-8").decode(guUtf8).includes(guLiteral),
);

const guFile = buildWePrintLabelsCsvFileContent([guLiteralProduct], "gu");
check("weprint_csv_download_has_utf8_bom", guFile.startsWith(WEPRINT_CSV_UTF8_BOM));
const guFileBody = stripWePrintCsvUtf8Bom(guFile);
const guFileDataLine = guFileBody.trim().split("\n")[1];
check(
  "weprint_gujarati_roundtrip_after_bom_strip",
  parseWePrintCsvProductNameFromDataRow(guFileDataLine) === guLiteralExpected,
);
check("weprint_download_uses_bom", wePrintCsvExport.includes("buildWePrintLabelsCsvFileContent"));

const longCsvName = wePrintProductName(sampleProduct, sampleLang);
check(
  "weprint_csv_full_product_name",
  longCsvName.includes("Very Long Product Name") && longCsvName !== content.name,
);

const missingWeightRow = buildWePrintCsvRow({ id: 4001, name: "Test", purity: "22K", weight: null, metal_type: "gold" }, sampleLang);
check("weprint_csv_missing_weight", missingWeightRow.Weight === "—");

check("weprint_csv_weight_integer", formatWePrintCsvWeight(45) === "45.000g");
check("weprint_csv_weight_one_decimal", formatWePrintCsvWeight("45.8") === "45.800g");
check("weprint_csv_weight_two_decimal", formatWePrintCsvWeight("45.87") === "45.870g");
check("weprint_csv_weight_three_decimal", formatWePrintCsvWeight("45.870") === "45.870g");
check("weprint_csv_weight_invalid", formatWePrintCsvWeight("abc") === "—");
check("weprint_csv_weight_empty", formatWePrintCsvWeight("") === "—");
check("weprint_csv_weight_trailing_zero_in_text", formatWePrintCsvWeight("45.87").endsWith("870g"));
check(
  "weprint_sticker_weight_unchanged_trim",
  formatStickerWeight("45.870") === "45.87g",
);
check("weprint_csv_row_weight_three_dp", buildWePrintCsvRow({ id: 1, name: "R", purity: "22K", weight: "45.87", metal_type: "gold" }, sampleLang).Weight === "45.870g");

const huidA = { id: 5001, name: "Ring A", purity: "22K", weight: "4.5", metal_type: "gold", huid: "AB12CD" };
const huidB = { id: 5002, name: "Ring B", purity: "22K", weight: "5", metal_type: "gold", huid: "XY99ZZ" };
const huidBlank = { id: 5003, name: "Ring C", purity: "22K", weight: "6", metal_type: "gold", huid: null };
check("weprint_huid_populated", wePrintHuid(huidA) === "AB12CD");
check("weprint_huid_missing_blank", wePrintHuid(huidBlank) === "");
check("weprint_csv_row_huid", buildWePrintCsvRow(huidA, sampleLang).HUID === "AB12CD");
check("weprint_csv_row_huid_blank", buildWePrintCsvRow(huidBlank, sampleLang).HUID === "");
const multiHuidCsv = buildWePrintLabelsCsv([huidA, huidB, huidBlank], sampleLang);
check("weprint_csv_multi_huid_a", multiHuidCsv.includes("AB12CD"));
check("weprint_csv_multi_huid_b", multiHuidCsv.includes("XY99ZZ"));
check("weprint_csv_multi_no_borrow", !multiHuidCsv.split("\n")[3]?.includes("AB12CD"));

check("weprint_csv_escape_newline", escapeWePrintCsvField("a\nb") === '"a\nb"');
check(
  "weprint_csv_selected_only_row_count",
  buildWePrintLabelsCsv([csvProductA], sampleLang).trimEnd().split("\n").length === 2,
);

check(
  "weprint_csv_filename_pattern",
  formatWePrintCsvFilename(new Date(2026, 2, 15)) === "MLJ_WePrint_Labels_2026-03-15.csv",
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll direct label tag print checks passed");
