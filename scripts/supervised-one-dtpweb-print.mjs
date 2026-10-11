/**
 * ONE supervised physical dtpweb print via standalone Chrome + existing UI pipeline.
 * Requires: dev servers running, dtpweb assistant, LD0801 connected manually if needed.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorkspaceEnv } from "../artifacts/jewelry-shop/scripts/load-workspace-env.mjs";

loadWorkspaceEnv();

const PORT = Number(process.env.PORT ?? "5173");
const APP_URL = `http://127.0.0.1:${PORT}/barcodes`;
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

const diagnostics = {
  console: [],
  dtpwebHttp: [],
  productUsed: null,
  connected: false,
  printClicked: false,
  errors: [],
};

function log(msg, detail) {
  const line = detail !== undefined ? `${msg} ${JSON.stringify(detail)}` : msg;
  console.log(`[supervised-print] ${line}`);
  diagnostics.console.push(line);
}

async function main() {
  const puppeteerPath = path.join(path.dirname(fileURLToPath(import.meta.url)), ".puppeteer-tmp", "node_modules", "puppeteer-core", "lib", "esm", "puppeteer", "puppeteer-core.js");
  const puppeteer = await import(new URL(`file:///${puppeteerPath.replace(/\\/g, "/")}`).href);
  const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (!chromePath) {
    throw new Error("Google Chrome not found. Set CHROME_PATH.");
  }

  log("launching_chrome", { chromePath, appUrl: APP_URL });
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: false,
    defaultViewport: { width: 1280, height: 900 },
    args: ["--window-size=1280,900"],
  });

  try {
    const page = await browser.newPage();
    page.on("console", (msg) => {
      const text = msg.text();
      if (text.includes("[label-printer]") || text.includes("dtpweb print:")) {
        log("browser_console", text);
      }
    });
    page.on("pageerror", (err) => diagnostics.errors.push(String(err)));

    await page.setRequestInterception(true);
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("127.0.0.1:15216") && /StartJob|DrawText|Draw2DQRCode|CommitJob/.test(url)) {
        const postData = req.postData() ?? "";
        diagnostics.dtpwebHttp.push({ phase: "request", url, method: req.method(), postData });
        log("dtpweb_http_request", { url, postData: postData.slice(0, 300) });
      }
      req.continue();
    });
    page.on("response", async (res) => {
      const url = res.url();
      if (url.includes("127.0.0.1:15216") && /StartJob|DrawText|Draw2DQRCode|CommitJob/.test(url)) {
        let body = "";
        try {
          body = await res.text();
        } catch {
          body = "";
        }
        diagnostics.dtpwebHttp.push({ phase: "response", url, status: res.status(), body: body.slice(0, 500) });
        log("dtpweb_http_response", { url, status: res.status(), body: body.slice(0, 300) });
      }
    });

    await page.goto(APP_URL, { waitUntil: "networkidle2", timeout: 120_000 });

    if (page.url().includes("/login")) {
      log("awaiting_manual_login", { seconds: 180 });
      await page.waitForFunction(() => !window.location.pathname.includes("/login"), { timeout: 180_000 });
      await page.goto(APP_URL, { waitUntil: "networkidle2", timeout: 120_000 });
    }

    log("secure_context", await page.evaluate(() => window.isSecureContext));

    const connectBtn = await page.waitForFunction(
      () => {
        const buttons = [...document.querySelectorAll("button")];
        return buttons.find((b) => (b.textContent ?? "").trim() === "Connect Printer") ?? null;
      },
      { timeout: 120_000 },
    ).then((h) => h.asElement());
    if (!connectBtn) {
      const buttons = await page.$$eval("button", (els) => els.map((e) => e.textContent?.trim()).filter(Boolean));
      log("buttons_found", buttons.slice(0, 20));
      throw new Error("Connect Printer button not found");
    }
    await connectBtn.click();
    log("connect_printer_clicked");

    await page.waitForFunction(
      () => document.body.innerText.includes("LD0801-Y6073210160"),
      { timeout: 120_000 },
    );
    diagnostics.connected = true;
    log("printer_connected");

    await page.waitForSelector("button", { timeout: 30_000 });
    const printButtons = await page.$$('button');
    let printBtn = null;
    for (const btn of printButtons) {
      const text = await btn.evaluate((el) => el.textContent?.trim() ?? "");
      if (text === "Print Tag") {
        printBtn = btn;
        break;
      }
    }
    if (!printBtn) throw new Error("Print Tag button not found");

    const productInfo = await printBtn.evaluate((btn) => {
      const card = btn.closest(".rounded-2xl");
      const name = card?.querySelector(".font-semibold")?.textContent?.trim() ?? "";
      const barcode = card?.querySelector(".font-mono")?.textContent?.trim() ?? "";
      return { name, barcode };
    });
    diagnostics.productUsed = productInfo;
    log("product_selected", productInfo);

    await printBtn.click();
    diagnostics.printClicked = true;
    log("print_tag_clicked_once");

    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("*")].some((el) => {
          const t = el.textContent ?? "";
          return t.includes("Tag printed") || t.includes("Print failed") || t.includes("printerPrintFailed");
        }),
      { timeout: 90_000 },
    ).catch(() => log("print_toast_timeout"));

    await new Promise((r) => setTimeout(r, 5000));
    log("test_complete_waiting_for_physical_output");
  } finally {
    await browser.close();
  }

  const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "supervised-dtpweb-print-diagnostics.json");
  fs.writeFileSync(outPath, JSON.stringify(diagnostics, null, 2));
  log("diagnostics_written", outPath);
}

main().catch((err) => {
  console.error("[supervised-print] FATAL", err);
  process.exit(1);
});
