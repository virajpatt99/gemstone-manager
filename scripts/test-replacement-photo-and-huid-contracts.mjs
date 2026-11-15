/**
 * Contracts for replacement bill photo reuse + HUID release-after-void policy.
 * Run: node --experimental-strip-types scripts/test-replacement-photo-and-huid-contracts.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { shouldReleaseProductHuidAfterVoid } from "../artifacts/api-server/src/lib/huid.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const sheet = fs.readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/components/SaleAddProductSheet.tsx"),
  "utf8",
);
const newSale = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
const ownership = fs.readFileSync(
  path.join(root, "artifacts/api-server/src/lib/huidOwnership.ts"),
  "utf8",
);
const sales = fs.readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const share = fs.readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/shareInvoiceWhatsApp.ts"),
  "utf8",
);
const exportPdf = fs.readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/exportInvoicePrintPdf.ts"),
  "utf8",
);
const invoicePdf = fs.readFileSync(
  path.join(root, "artifacts/api-server/src/lib/invoicePrintPdf.ts"),
  "utf8",
);

check(
  "sheet_reuses_fulfilment_product",
  sheet.includes("linkedFulfilmentProduct") && sheet.includes("fetchProduct(reuseId)"),
);
check(
  "sheet_does_not_delete_photos_on_reuse",
  !/DELETE.*product_images|removeItem.*images/i.test(sheet),
);
check(
  "new_sale_autofills_linked_product_photos",
  newSale.includes("handoverImageUrl") && newSale.includes("/api/products/${productId}"),
);
check(
  "void_path_no_product_image_delete",
  !/product_images[\s\S]{0,200}delete|DELETE FROM product_images/i.test(sales),
);

check(
  "void_releases_huid_when_no_other_owner",
  shouldReleaseProductHuidAfterVoid({ productStillActiveOwner: true, otherActiveOwner: null }),
);
check(
  "void_keeps_huid_when_other_sale_owns",
  !shouldReleaseProductHuidAfterVoid({
    productStillActiveOwner: false,
    otherActiveOwner: { kind: "sale", saleId: 1, saleItemId: 2 },
  }),
);
check(
  "release_update_allows_qty_gt_0",
  ownership.includes("SET huid = NULL") && !/AND quantity <= 0\s*\n\s*RETURNING id/.test(ownership),
);
check("voided_sales_still_excluded_from_active_owner", ownership.includes("s.status <> 'voided'"));

check("pdf_export_surfaces_codes", exportPdf.includes("InvoicePdfExportError") && exportPdf.includes("code"));
check("share_returns_pdf_detail", share.includes("detail") && share.includes("InvoicePdfExportError"));
check(
  "chromium_uses_load_not_networkidle_wait",
  invoicePdf.includes('waitUntil: "load"') && !/waitUntil:\s*"networkidle0"/.test(invoicePdf),
);
check("share_still_uses_export_print_pdf", share.includes("exportInvoicePrintPdf") && share.includes('text: ""'));
check(
  "no_html2canvas_jspdf_imports",
  !/from ["'].*html2canvas|import\(["']html2canvas|from ["'].*jspdf|import\(["']jspdf/i.test(share + exportPdf),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll replacement photo/HUID/PDF contract checks passed");
