/**
 * Run INSIDE the Docker image (Debian Chromium) — no TypeScript loader required.
 *
 *   docker run --rm --entrypoint node IMAGE scripts/docker-verify-pdf.mjs
 *
 * Also exercises the same CHROME_PATH / REQUIRE_SYSTEM_CHROME contract as the API.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import os from "node:os";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
process.env.REQUIRE_SYSTEM_CHROME = "1";

function resolveChromePath() {
  const env = process.env.CHROME_PATH?.trim();
  if (env && fs.existsSync(env)) return env;
  for (const c of [
    "/usr/local/bin/suvarna-chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ]) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

const chromePath = resolveChromePath();
if (!chromePath) {
  console.error("FAIL  chrome_executable_missing");
  process.exit(1);
}
process.env.CHROME_PATH = chromePath;

const probe = spawnSync(chromePath, ["--version", "--no-sandbox", "--disable-gpu"], {
  encoding: "utf8",
  timeout: 60_000,
});
const versionLine = `${probe.stdout || ""}${probe.stderr || ""}`.trim().split(/\r?\n/)[0] || "";
console.log("CHROME_PATH", chromePath);
console.log("CHROME_VERSION", versionLine);
console.log("PROBE_OK", probe.status === 0);
console.log("LAUNCH_SOURCE", "system");
if (probe.status !== 0) process.exit(1);

const require = createRequire(path.join(root, "artifacts/api-server/package.json"));
const puppeteer = (await import(pathToFileURL(require.resolve("puppeteer-core")).href)).default;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 12mm; }
body { font-family: Liberation Sans, Noto Sans, DejaVu Sans, sans-serif; }
</style></head><body>
<div class="invoice-page">
  <h1>MAVJIBHAI LALLUBHAI JEWELLERS</h1>
  <p>Docker Chromium invoice PDF verification</p>
</div>
</body></html>`;

const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), "suvarna-pdf-"));
const htmlPath = path.join(tmp, "invoice.html");
await fs.promises.writeFile(htmlPath, html, "utf8");

let browser = null;
try {
  browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--font-render-hinting=none",
    ],
  });
  console.log("PUPPETEER_CONNECTED", true);
  const page = await browser.newPage();
  await page.goto(`file://${htmlPath}`, { waitUntil: "load", timeout: 45_000 });
  const pdf = Buffer.from(
    await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
    }),
  );
  const sig = pdf.subarray(0, 5).toString("utf8");
  console.log("PDF_BYTES", pdf.length);
  console.log("PDF_SIG", sig);
  if (sig !== "%PDF-" || pdf.length < 100) {
    console.error("FAIL  pdf_invalid");
    process.exit(1);
  }
  const outPath = path.join(tmp, "suvarna-docker-verify.pdf");
  await fs.promises.writeFile(outPath, pdf);
  console.log("PDF_WRITTEN", outPath);
  console.log("DOCKER_PDF_VERIFY_PASS");
} catch (err) {
  console.error("FAIL  puppeteer_or_pdf", err instanceof Error ? err.message : String(err));
  process.exit(1);
} finally {
  if (browser) {
    try {
      await browser.close();
    } catch {
      /* ignore */
    }
  }
}
