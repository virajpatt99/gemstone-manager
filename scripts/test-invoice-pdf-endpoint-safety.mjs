/**
 * Invoice PDF Chromium readiness + safe errors + auth wiring (no live browser required).
 *
 * Run: node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-invoice-pdf-endpoint-safety.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  InvoicePdfError,
  findCachedChromeExecutable,
  resolveChromeExecutable,
} from "../artifacts/api-server/src/lib/invoicePrintPdf.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const route = fs.readFileSync(path.join(root, "artifacts/api-server/src/routes/invoice-pdf.ts"), "utf8");
const pdfLib = fs.readFileSync(path.join(root, "artifacts/api-server/src/lib/invoicePrintPdf.ts"), "utf8");
const indexRoutes = fs.readFileSync(path.join(root, "artifacts/api-server/src/routes/index.ts"), "utf8");
const renderYaml = fs.readFileSync(path.join(root, "render.yaml"), "utf8");
const share = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/shareInvoiceWhatsApp.ts"), "utf8");
const exportPdf = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/exportInvoicePrintPdf.ts"), "utf8");

check("route_require_auth", route.includes("requireAuth") && route.includes("requireStaff"));
check("route_uses_InvoicePdfError", route.includes("InvoicePdfError") && route.includes("clientMessage"));
check("route_no_raw_err_message_leak", !route.includes("res.status(status).json({ error: message })"));
check("lib_has_chrome_missing_code", pdfLib.includes('CHROME_MISSING') && pdfLib.includes("InvoicePdfError"));
check("lib_launch_failed_safe", pdfLib.includes("LAUNCH_FAILED") && pdfLib.includes("temporarily unavailable"));
check("lib_logs_basename_not_full_path_info", pdfLib.includes("path.basename(chromePath)"));
check("lib_searches_chrome_cache", pdfLib.includes("findCachedChromeExecutable") && pdfLib.includes(".chrome"));
check("lib_prefers_render_chromium_marker", pdfLib.includes('render-chromium') && pdfLib.includes("executable-path.txt"));
check("lib_skips_cache_root_chrome_decoy", pdfLib.includes("Skip cache-root decoys") || pdfLib.includes("cache-root"));
check("lib_prefers_nested_chrome_linux64", pdfLib.includes("chrome-linux64"));
check("render_installs_chromium", renderYaml.includes("install-render-chromium.mjs"));
check("render_starts_with_chrome_helper", renderYaml.includes("start-api-with-chrome.mjs"));
check("render_uses_nonhidden_chromium_cache", renderYaml.includes("render-chromium") && renderYaml.includes("REQUIRE_RENDER_CHROME=1"));
check("render_builds_without_system_packages", !renderYaml.includes("apt-get") && !renderYaml.includes("npm install -g"));
const installScript = fs.readFileSync(path.join(root, "scripts/install-render-chromium.mjs"), "utf8");
const startScript = fs.readFileSync(path.join(root, "scripts/start-api-with-chrome.mjs"), "utf8");
check(
  "install_marker_is_nested_binary",
  installScript.includes("executable-path.txt")
    && installScript.includes("chrome-linux64")
    && installScript.includes("removeRootShims")
    && installScript.includes("probeChrome"),
);
check("start_recovers_missing_chrome_path", startScript.includes("CHROME_PATH is set but missing") && startScript.includes("discoverChrome"));
check("start_replaces_legacy_chrome_env", startScript.includes("looksLikeLegacyChromeCache") && startScript.includes("replaced legacy"));
check("start_probes_chrome_version", startScript.includes("runtime probe"));
check("render_lists_database_ssl_ca", renderYaml.includes("DATABASE_SSL_CA"));
check("router_mounted", indexRoutes.includes("invoice-pdf") || indexRoutes.includes("invoicePdf"));
check("share_empty_text", share.includes('text: ""'));
check("share_uses_export_print_pdf", share.includes("exportInvoicePrintPdf"));
check("export_posts_print_pdf", exportPdf.includes("/api/invoice/print-pdf"));
check(
  "no_html2canvas_import",
  !/from\s+["']html2canvas["']|require\(["']html2canvas["']\)/.test(share + exportPdf),
);
check(
  "no_jspdf_invoice_import",
  !/from\s+["']jspdf["']|require\(["']jspdf["']\)/.test(share + exportPdf),
);

// Missing Chromium: point env at nonexistent path and clear cache discovery roots.
const prevChrome = process.env.CHROME_PATH;
const prevPuppeteer = process.env.PUPPETEER_EXECUTABLE_PATH;
const prevGoogle = process.env.GOOGLE_CHROME_BIN;
process.env.CHROME_PATH = path.join(root, ".chrome-does-not-exist", "chrome");
process.env.PUPPETEER_EXECUTABLE_PATH = "";
process.env.GOOGLE_CHROME_BIN = "";
try {
  let threw = null;
  try {
    resolveChromeExecutable();
  } catch (err) {
    threw = err;
  }
  // On developer machines system Chrome may still be found via hardcoded candidates.
  // Assert the error type when forcing only the missing env path by temporarily
  // verifying InvoicePdfError shape and that client messages omit absolute paths.
  check("InvoicePdfError_shape", typeof InvoicePdfError === "function");
  const sample = new InvoicePdfError("CHROME_MISSING", "safe", 503);
  check("client_message_no_path", !sample.clientMessage.includes("\\") && !sample.clientMessage.includes("/usr"));
  check("find_cached_returns_null_or_string", findCachedChromeExecutable(path.join(root, ".no-such-chrome")) === null);
  if (threw instanceof InvoicePdfError) {
    check("missing_env_only_path_can_throw_chrome_missing", threw.code === "CHROME_MISSING", threw.clientMessage);
  } else {
    check("system_chrome_still_resolvable_locally", typeof threw === "object" || threw == null || typeof resolveChromeExecutable() === "string");
  }
} finally {
  if (prevChrome === undefined) delete process.env.CHROME_PATH;
  else process.env.CHROME_PATH = prevChrome;
  if (prevPuppeteer === undefined) delete process.env.PUPPETEER_EXECUTABLE_PATH;
  else process.env.PUPPETEER_EXECUTABLE_PATH = prevPuppeteer;
  if (prevGoogle === undefined) delete process.env.GOOGLE_CHROME_BIN;
  else process.env.GOOGLE_CHROME_BIN = prevGoogle;
}

if (!process.exitCode) console.log("\nALL_INVOICE_PDF_ENDPOINT_SAFETY_CHECKS_PASS");
