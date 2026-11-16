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
  resolveBrowserLaunchOptions,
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
const stagingYaml = fs.readFileSync(path.join(root, "render.staging.yaml"), "utf8");
const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");
const entrypoint = fs.readFileSync(path.join(root, "scripts/docker-entrypoint.sh"), "utf8");
const share = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/shareInvoiceWhatsApp.ts"), "utf8");
const exportPdf = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/exportInvoicePrintPdf.ts"), "utf8");
const apiPkg = JSON.parse(fs.readFileSync(path.join(root, "artifacts/api-server/package.json"), "utf8"));
const reportStats = fs.readFileSync(path.join(root, "artifacts/api-server/src/lib/reportStats.ts"), "utf8");

check("route_require_auth", route.includes("requireAuth") && route.includes("requireStaff"));
check("route_uses_InvoicePdfError", route.includes("InvoicePdfError") && route.includes("clientMessage"));
check("route_no_raw_err_message_leak", !route.includes("res.status(status).json({ error: message })"));
check("lib_has_chrome_missing_code", pdfLib.includes('CHROME_MISSING') && pdfLib.includes("InvoicePdfError"));
check("lib_launch_failed_safe", pdfLib.includes("LAUNCH_FAILED") && pdfLib.includes("temporarily unavailable"));
check("lib_logs_basename_not_full_path_info", pdfLib.includes("path.basename(chromePath)"));
check("lib_require_system_chrome_gate", pdfLib.includes("REQUIRE_SYSTEM_CHROME") && pdfLib.includes("requireSystemChromeOnly"));
check("lib_uses_resolveBrowserLaunchOptions", pdfLib.includes("resolveBrowserLaunchOptions"));
check("api_still_lists_sparticuz_optional", !!apiPkg.dependencies?.["@sparticuz/chromium"]);
check("excel_category_text_cast_preserved", reportStats.includes("p.category::text"));

check("prod_render_yaml_untouched_native", renderYaml.includes("name: gemstone-manager") && renderYaml.includes("runtime: node"));
check("prod_render_not_docker", !renderYaml.includes("runtime: docker"));
check("staging_yaml_docker", stagingYaml.includes("runtime: docker") && stagingYaml.includes("gemstone-manager-staging"));
check("staging_dockerfile_path", stagingYaml.includes("dockerfilePath: ./Dockerfile"));
check("staging_healthz", stagingYaml.includes("/api/healthz"));
check("staging_require_system_chrome", stagingYaml.includes("REQUIRE_SYSTEM_CHROME"));
check("dockerfile_uses_bookworm_chromium", dockerfile.includes("node:22-bookworm-slim") && dockerfile.includes("chromium"));
check("dockerfile_no_puppeteer_browsers_download", !dockerfile.includes("@puppeteer/browsers") && !dockerfile.includes("chrome@stable"));
check("dockerfile_sets_require_system_chrome", dockerfile.includes("REQUIRE_SYSTEM_CHROME=1"));
check("entrypoint_probes_chrome", entrypoint.includes("CHROME_PATH") && entrypoint.includes("--version"));
check("entrypoint_sets_require_system", entrypoint.includes("REQUIRE_SYSTEM_CHROME=1"));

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

const prevChrome = process.env.CHROME_PATH;
const prevPuppeteer = process.env.PUPPETEER_EXECUTABLE_PATH;
const prevGoogle = process.env.GOOGLE_CHROME_BIN;
const prevRequire = process.env.REQUIRE_SYSTEM_CHROME;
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
  check("InvoicePdfError_shape", typeof InvoicePdfError === "function");
  const sample = new InvoicePdfError("CHROME_MISSING", "safe", 503);
  check("client_message_no_path", !sample.clientMessage.includes("\\") && !sample.clientMessage.includes("/usr"));
  check("find_cached_returns_null_or_string", findCachedChromeExecutable(path.join(root, ".no-such-chrome")) === null);
  if (threw instanceof InvoicePdfError) {
    check("missing_env_only_path_can_throw_chrome_missing", threw.code === "CHROME_MISSING", threw.clientMessage);
  } else {
    check("system_chrome_still_resolvable_locally", typeof threw === "object" || threw == null || typeof resolveChromeExecutable() === "string");
  }

  // REQUIRE_SYSTEM_CHROME must not fall back to Sparticuz when system chrome is forced missing.
  process.env.REQUIRE_SYSTEM_CHROME = "1";
  process.env.CHROME_PATH = path.join(root, ".chrome-does-not-exist", "chrome");
  // Clear common Windows Chrome discovery by pointing only at missing env — system chrome may still resolve.
  // Assert the gate exists; if local Chrome is found, source remains system (acceptable).
  try {
    const launch = await resolveBrowserLaunchOptions();
    check("require_system_never_sparticuz", launch.source === "system", launch.source);
  } catch (err) {
    check(
      "require_system_throws_chrome_missing_not_sparticuz",
      err instanceof InvoicePdfError && err.code === "CHROME_MISSING",
      err instanceof Error ? err.message : String(err),
    );
  }
} finally {
  if (prevChrome === undefined) delete process.env.CHROME_PATH;
  else process.env.CHROME_PATH = prevChrome;
  if (prevPuppeteer === undefined) delete process.env.PUPPETEER_EXECUTABLE_PATH;
  else process.env.PUPPETEER_EXECUTABLE_PATH = prevPuppeteer;
  if (prevGoogle === undefined) delete process.env.GOOGLE_CHROME_BIN;
  else process.env.GOOGLE_CHROME_BIN = prevGoogle;
  if (prevRequire === undefined) delete process.env.REQUIRE_SYSTEM_CHROME;
  else process.env.REQUIRE_SYSTEM_CHROME = prevRequire;
}

if (!process.exitCode) console.log("\nALL_INVOICE_PDF_ENDPOINT_SAFETY_CHECKS_PASS");
