/**
 * WhatsApp share uses Chromium PDF from Print Invoice HTML.
 * Run: node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-whatsapp-invoice-share.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildInvoicePrintDocument } from "../artifacts/jewelry-shop/src/lib/gst-invoice.ts";
import { customerMobileForWhatsApp } from "../artifacts/jewelry-shop/src/lib/shareInvoiceWhatsApp.ts";
import { buildWaMeUrl } from "../artifacts/jewelry-shop/src/lib/whatsappBroadcast.ts";

globalThis.window = { location: { origin: "http://127.0.0.1:5173" } };

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const snap = {
  invoiceNo: "Gold · MLJ-140",
  invoiceNumberRaw: "MLJ-140",
  invoiceBook: "gold",
  date: "2026-11-15",
  customer: { name: "Test", mobile: "9876543210", city: "Veraval", address: "", customerId: 1 },
  items: [
    {
      name: "Ring",
      purity: "22K",
      metalType: "gold",
      pcs: 1,
      grossWeight: "5",
      netWeight: "4.5",
      metalRate: 7000,
      metalValue: 1000,
      makingChargeAmount: 100,
      taxableValue: 1100,
      gstAmount: 33,
      barcode: "MLJ1",
    },
  ],
  metalRate: 7000,
  subtotal: 1100,
  gst: 33,
  total: 1133,
  advancePaid: 1133,
  remaining: 0,
  paymentMethod: "cash",
  salesPerson: "Owner",
};

check("mobile_ok", customerMobileForWhatsApp("9876543210").mobile10 === "9876543210");
check("wa_me_empty", buildWaMeUrl("9876543210", "").startsWith("https://wa.me/919876543210"));

const doc = buildInvoicePrintDocument(snap, "en");
check("print_doc_base", doc.fileBaseName === "Gold_MLJ-140");
check("print_doc_html_source", doc.html.includes("MAVJIBHAI") && doc.html.includes("મેઘપુર"));

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const shareSrc = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/shareInvoiceWhatsApp.ts"), "utf8");
const exportSrc = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/exportInvoicePrintPdf.ts"), "utf8");
check("uses_exportInvoicePrintPdf", shareSrc.includes("exportInvoicePrintPdf"));
check("export_posts_print_pdf_api", exportSrc.includes("/api/invoice/print-pdf"));
check("share_empty_text", shareSrc.includes('text: ""'));
check("share_rejects_non_pdf", shareSrc.includes("application/pdf"));
check(
  "no_html2canvas_import",
  !/from\s+["']html2canvas["']|require\(["']html2canvas["']\)/.test(shareSrc + exportSrc),
);
check(
  "no_jspdf_invoice_import",
  !/from\s+["']jspdf["']|require\(["']jspdf["']\)/.test(shareSrc + exportSrc),
);

const pdfPath = path.join(root, ".local-e2e-logs", "Gold_MLJ-140.pdf");
if (fs.existsSync(pdfPath)) {
  const buf = fs.readFileSync(pdfPath);
  check("generated_pdf_exists", buf.subarray(0, 5).toString() === "%PDF-", `size=${buf.length}`);
} else {
  console.log("INFO  Gold_MLJ-140.pdf not yet in .local-e2e-logs (run test-invoice-print-pdf.mjs)");
}

if (!process.exitCode) console.log("\nALL_WHATSAPP_INVOICE_CHECKS_PASS");
