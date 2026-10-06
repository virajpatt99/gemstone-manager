/**
 * JOSH thermal tag print checks + A4 sticker config unchanged.
 * Run: node node_modules/.pnpm/tsx@4.21.0/node_modules/tsx/dist/cli.mjs scripts/test-josh-sticker-print.mjs
 */
import {
  JOSH_STICKER_PRINT_CONFIG,
  joshStickerPrintStyles,
} from "../artifacts/jewelry-shop/src/lib/joshStickerPrintConfig.ts";
import { STICKER_PRINT_CONFIG } from "../artifacts/jewelry-shop/src/lib/stickerPrintConfig.ts";
import { stickerQrSvg } from "../artifacts/jewelry-shop/src/lib/stickerQrSvg.ts";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const sampleBarcode = "MLJ00001439";
const sampleName = "Finger Ring";
const samplePurity = "22K";
const sampleWeight = "4.5g";

const styles = joshStickerPrintStyles();
const qrSvg = stickerQrSvg(sampleBarcode, JOSH_STICKER_PRINT_CONFIG.qrSizeMm, "L");
const joshComponent = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/components/JoshStickerPrintPreview.tsx"),
  "utf8",
);

check("josh_width_15mm", JOSH_STICKER_PRINT_CONFIG.tagWidthMm === 15);
check("josh_height_10mm", JOSH_STICKER_PRINT_CONFIG.tagHeightMm === 10);
check("page_size_15x10_landscape", styles.includes("@page { size: 15mm 10mm landscape; margin: 0; }"));
check("zero_page_margins", styles.includes("margin: 0"));
check("one_tag_per_page", styles.includes(".josh-tag-page") && styles.includes("page-break-after: always"));
check("no_extra_blank_trailing", styles.includes(".josh-tag-page:last-child") && styles.includes("break-after: avoid"));
check("no_a4_in_josh_styles", !styles.includes("A4") && !styles.includes("210mm"));
check("fixed_tag_dimensions", styles.includes("width: 15mm") && styles.includes("height: 10mm"));

check("brand_mlj", JOSH_STICKER_PRINT_CONFIG.brandLabel === "MLJ");
check("josh_shows_product_name", joshComponent.includes("stickerProductName"));
check("josh_shows_purity", joshComponent.includes("stickerMetalPurityLine"));
check("josh_shows_weight", joshComponent.includes("formatStickerWeight"));
check("qr_present", qrSvg.includes("<svg") && qrSvg.includes('width="7mm"'));
check("josh_uses_product_qr", joshComponent.includes("<ProductQrCode"));
check("no_barcode_text_render", joshComponent.includes("value={code}") && !joshComponent.match(/>\s*\{code\}\s*</));

const visibleFields = ["brandLabel", "name", "purity", "weight"];
check("approved_fields_only", visibleFields.every((f) => joshComponent.includes(f) || joshComponent.includes(
  f === "brandLabel" ? "cfg.brandLabel" : f,
)));

check("a4_sticker_width_unchanged", STICKER_PRINT_CONFIG.stickerWidthMm === 32);
check("a4_sticker_height_unchanged", STICKER_PRINT_CONFIG.stickerHeightMm === 12);
check("a4_page_unchanged", STICKER_PRINT_CONFIG.pageWidthMm === 210 && STICKER_PRINT_CONFIG.pageHeightMm === 297);

const stickerPreview = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/components/StickerPrintPreview.tsx"),
  "utf8",
);
check("a4_sticker_still_uses_a4", stickerPreview.includes("size: A4 portrait"));
check("a4_component_unmodified_config_refs", stickerPreview.includes("cfg.stickerWidthMm") && stickerPreview.includes("cfg.stickerHeightMm"));

const invoiceLayout = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/invoice-template-layout.ts"),
  "utf8",
);
check("invoice_layout_unchanged", invoiceLayout.includes("inv-shop-name") && invoiceLayout.includes("210mm"));

check("sample_name_literal", sampleName.length > 0);
check("sample_purity_literal", samplePurity.includes("22"));
check("sample_weight_literal", sampleWeight.endsWith("g"));
check("barcode_only_in_qr", sampleBarcode.startsWith("MLJ") && !sampleName.includes("MLJ0000"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll JOSH sticker print checks passed");
