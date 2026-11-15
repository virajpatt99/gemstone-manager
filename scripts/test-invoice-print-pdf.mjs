/**
 * Chromium print-to-PDF from approved invoice HTML (no html2canvas/jsPDF).
 * Run: node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-invoice-print-pdf.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildInvoiceHtml } from "../artifacts/jewelry-shop/src/lib/gst-invoice.ts";
import {
  embedInvoiceAssetsForPdf,
  renderInvoiceHtmlToPdf,
  resolveChromeExecutable,
} from "../artifacts/api-server/src/lib/invoicePrintPdf.ts";

globalThis.window = { location: { origin: "http://127.0.0.1:5173" } };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const snap = {
  invoiceNo: "Gold · MLJ-140",
  invoiceNumberRaw: "MLJ-140",
  invoiceBook: "gold",
  date: "2026-11-15",
  customer: { name: "Viraj", mobile: "8306409871", city: "veraval", address: "", customerId: 1 },
  items: [
    {
      name: "Finger Ring",
      purity: "20K",
      metalType: "gold",
      pcs: 1,
      grossWeight: "7",
      netWeight: "7",
      metalRate: 12300,
      metalValue: 86100,
      makingChargeAmount: 17220,
      taxableValue: 103320,
      gstAmount: 3099.6,
      barcode: "MLJ00000213",
      huid: null,
    },
  ],
  metalRate: 12300,
  subtotal: 103320,
  gst: 3099.6,
  total: 106419.6,
  advancePaid: 106419.6,
  remaining: 0,
  paymentMethod: "cash",
  salesPerson: "VIRAJ PATT",
};

const html = buildInvoiceHtml(snap, "en");
check("html_has_template", html.includes("invoice-page") && html.includes("મેઘપુર"));
const embedded = embedInvoiceAssetsForPdf(html);
check("assets_inlined_data_uri", embedded.includes("data:image/png;base64,"));
check("no_localhost_asset_left", !/src=["']https?:\/\/127\.0\.0\.1[^"']+\.(png|jpe?g)/i.test(embedded));

let chrome;
try {
  chrome = resolveChromeExecutable();
  check("chrome_found", !!chrome, chrome);
} catch (e) {
  check("chrome_found", false, e instanceof Error ? e.message : String(e));
  process.exit(process.exitCode || 1);
}

const { pdf, bytes } = await renderInvoiceHtmlToPdf(html);
check("pdf_signature", pdf.subarray(0, 5).toString("utf8") === "%PDF-");
check("pdf_size_reasonable", bytes > 20_000, `bytes=${bytes}`);

const outDir = path.join(root, ".local-e2e-logs");
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, "Gold_MLJ-140.pdf");
fs.writeFileSync(outPath, pdf);
check("pdf_written", fs.existsSync(outPath), outPath);

// Also copy to Downloads for owner comparison
try {
  const dl = path.join(process.env.USERPROFILE || "", "Downloads", "Gold_MLJ-140.pdf");
  if (process.env.USERPROFILE) fs.copyFileSync(outPath, dl);
} catch {
  /* ignore */
}

if (!process.exitCode) console.log("\nALL_INVOICE_PRINT_PDF_CHECKS_PASS");
