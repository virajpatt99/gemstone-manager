/**
 * Chromium print-to-PDF for the approved invoice HTML (same document as Print Invoice).
 * Uses puppeteer-core + system Chrome (local) or @sparticuz/chromium (Render/Linux, no apt).
 * Not html2canvas / jsPDF.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { logger } from "./logger";

type LaunchOpts = {
  executablePath: string;
  args: string[];
  headless: boolean | "shell";
  source: "system" | "sparticuz";
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type InvoicePdfErrorCode =
  | "CHROME_MISSING"
  | "LAUNCH_FAILED"
  | "RENDER_FAILED"
  | "INVALID_HTML";

/** Client-safe PDF errors (no filesystem paths or secrets). */
export class InvoicePdfError extends Error {
  readonly code: InvoicePdfErrorCode;
  readonly clientMessage: string;
  readonly httpStatus: number;

  constructor(code: InvoicePdfErrorCode, clientMessage: string, httpStatus: number, cause?: unknown) {
    super(clientMessage, cause !== undefined ? { cause } : undefined);
    this.name = "InvoicePdfError";
    this.code = code;
    this.clientMessage = clientMessage;
    this.httpStatus = httpStatus;
  }
}

/** Jewelry-shop public assets (logos) for offline embedding during PDF render. */
function resolveJewelryPublicDir(): string {
  const candidates = [
    path.resolve(__dirname, "../../../jewelry-shop/public"),
    path.resolve(process.cwd(), "artifacts/jewelry-shop/public"),
    path.resolve(process.cwd(), "artifacts/jewelry-shop/dist/public"),
    path.resolve(process.cwd(), "../jewelry-shop/public"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0]!;
}

function isExecutableCandidate(filePath: string): boolean {
  try {
    if (!filePath || !fs.existsSync(filePath)) return false;
    const st = fs.statSync(filePath);
    return st.isFile();
  } catch {
    return false;
  }
}

/** Read build-time marker written by scripts/install-render-chromium.mjs. */
function resolveChromeFromMarker(projectRoot: string): string | null {
  const marker = path.join(projectRoot, "render-chromium", "executable-path.txt");
  if (!fs.existsSync(marker)) return null;
  try {
    const rel = fs.readFileSync(marker, "utf8").trim().split(/\r?\n/)[0]?.trim();
    if (!rel) return null;
    const abs = path.resolve(projectRoot, rel);
    return isExecutableCandidate(abs) ? abs : null;
  } catch {
    return null;
  }
}

/** Locate Chrome downloaded by `@puppeteer/browsers` (Render: render-chromium/). */
export function findCachedChromeExecutable(cacheRoot?: string): string | null {
  const cwd = process.cwd();
  const fromMarker = resolveChromeFromMarker(cwd);
  if (fromMarker) return fromMarker;

  const roots = [
    cacheRoot,
    process.env.PUPPETEER_CACHE_DIR,
    process.env.PUPPETEER_DOWNLOAD_PATH,
    path.resolve(cwd, "render-chromium"),
    path.resolve(cwd, ".chrome"),
    path.resolve(cwd, ".cache/puppeteer"),
  ].filter((v): v is string => !!v && v.trim() !== "");

  const names =
    process.platform === "win32"
      ? ["chrome.exe", "chrome-headless-shell.exe"]
      : ["chrome", "google-chrome", "chromium", "chrome-headless-shell"];

  const preferred: string[] = [];
  const fallback: string[] = [];

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const rootAbs = path.resolve(root);
    const stack = [rootAbs];
    let scanned = 0;
    while (stack.length > 0 && scanned < 8000) {
      const dir = stack.pop()!;
      scanned += 1;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const ent of entries) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (ent.name === "node_modules" || ent.name === ".git") continue;
          stack.push(full);
          continue;
        }
        if (!(ent.isFile() || ent.isSymbolicLink()) || !names.includes(ent.name)) continue;
        if (!isExecutableCandidate(full)) continue;
        // Skip cache-root decoys (historical root-level chrome shim).
        if (path.dirname(full) === rootAbs) continue;
        const norm = full.split(path.sep).join("/");
        if (/chrome-linux64\/chrome$/.test(norm) || /chrome-win64\/chrome\.exe$/i.test(norm)) {
          preferred.push(full);
        } else {
          fallback.push(full);
        }
      }
    }
  }
  return preferred[0] ?? fallback[0] ?? null;
}

function isLegacyChromeCachePath(p: string): boolean {
  const norm = p.split(path.sep).join("/");
  return norm.includes("/.chrome/") || norm.endsWith("/.chrome") || norm.includes("/.cache/puppeteer/");
}

function chromeCandidates(): string[] {
  const rawEnv = [
    process.env.CHROME_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.GOOGLE_CHROME_BIN,
  ].filter((v): v is string => !!v && v.trim() !== "");

  const cached = findCachedChromeExecutable();
  // Prefer render-chromium over a stale dashboard CHROME_PATH under .chrome/.
  const fromEnv = rawEnv.filter((p) => !(cached && isLegacyChromeCachePath(p)));

  const win = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    path.join(process.env.LOCALAPPDATA || "", "Google\\Chrome\\Application\\chrome.exe"),
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  const linux = [
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
  ];
  const mac = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ];

  return [...fromEnv, ...(cached ? [cached] : []), ...win, ...linux, ...mac];
}

export function resolveChromeExecutable(): string {
  for (const candidate of chromeCandidates()) {
    try {
      if (candidate && isExecutableCandidate(candidate)) return candidate;
    } catch {
      /* ignore */
    }
  }
  throw new InvoicePdfError(
    "CHROME_MISSING",
    "Invoice PDF is temporarily unavailable. Chromium is not configured on this server.",
    503,
  );
}

/** Docker / staging images set REQUIRE_SYSTEM_CHROME=1 — never silently use Sparticuz. */
function requireSystemChromeOnly(): boolean {
  const flag = (process.env.REQUIRE_SYSTEM_CHROME || "").trim().toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes";
}

/**
 * Prefer system/env Chromium (Docker Debian Chromium via CHROME_PATH → source "system").
 * Sparticuz is only a last-resort fallback when REQUIRE_SYSTEM_CHROME is unset
 * (local/native experiments). Docker staging must set REQUIRE_SYSTEM_CHROME=1.
 */
export async function resolveBrowserLaunchOptions(): Promise<LaunchOpts> {
  const systemOnly = requireSystemChromeOnly();

  try {
    const executablePath = resolveChromeExecutable();
    return {
      executablePath,
      headless: true,
      source: "system",
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--font-render-hinting=none",
      ],
    };
  } catch (err) {
    if (!(err instanceof InvoicePdfError) || err.code !== "CHROME_MISSING") throw err;
    if (systemOnly) {
      throw new InvoicePdfError(
        "CHROME_MISSING",
        "Invoice PDF is temporarily unavailable. Chromium is not configured on this server.",
        503,
        err,
      );
    }
  }

  try {
    const chromium = (await import("@sparticuz/chromium")).default;
    chromium.setGraphicsMode = false;
    const executablePath = await chromium.executablePath();
    if (!executablePath || !isExecutableCandidate(executablePath)) {
      throw new Error("sparticuz_executable_missing");
    }
    return {
      executablePath,
      headless: "shell",
      source: "sparticuz",
      args: [...chromium.args, "--font-render-hinting=none"],
    };
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err.name : "sparticuz_error" },
      "Bundled Chromium (@sparticuz/chromium) unavailable",
    );
    throw new InvoicePdfError(
      "CHROME_MISSING",
      "Invoice PDF is temporarily unavailable. Chromium is not configured on this server.",
      503,
      err,
    );
  }
}

function mimeForAsset(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".webp") return "image/webp";
  return "application/octet-stream";
}

/**
 * Rewrite remote/local invoice asset URLs to data URIs from jewelry-shop/public
 * so Chromium does not depend on Vite (127.0.0.1:5173) during headless print.
 */
export function embedInvoiceAssetsForPdf(html: string): string {
  const publicDir = resolveJewelryPublicDir();
  const known = ["mlj-logo-transparent.png", "bis-logo.png", "mlj-logo-new-transparent.png", "mlj-logo-new.jpeg", "logo.jpeg"];

  let out = html;
  for (const name of known) {
    const filePath = path.join(publicDir, name);
    if (!fs.existsSync(filePath)) continue;
    const b64 = fs.readFileSync(filePath).toString("base64");
    const dataUri = `data:${mimeForAsset(filePath)};base64,${b64}`;
    const re = new RegExp(`src=["']([^"']*${name.replace(/\./g, "\\.")})["']`, "gi");
    out = out.replace(re, `src="${dataUri}"`);
  }

  out = out.replace(/<div class="no-print"[\s\S]*?<\/div>/gi, "");
  return out;
}

export type RenderInvoicePdfResult = {
  pdf: Buffer;
  chromePath: string;
  bytes: number;
};

/**
 * Render the approved invoice HTML to a binary PDF via Chromium print.
 * Preserves CSS @page A4 / print styles (preferCSSPageSize + printBackground).
 */
export async function renderInvoiceHtmlToPdf(htmlInput: string): Promise<RenderInvoicePdfResult> {
  let launch: LaunchOpts;
  try {
    launch = await resolveBrowserLaunchOptions();
  } catch (err) {
    if (err instanceof InvoicePdfError) throw err;
    throw new InvoicePdfError(
      "CHROME_MISSING",
      "Invoice PDF is temporarily unavailable. Chromium is not configured on this server.",
      503,
      err,
    );
  }
  const chromePath = launch.executablePath;

  const html = embedInvoiceAssetsForPdf(htmlInput);
  if (!html.includes("invoice-page") || !html.includes("MAVJIBHAI")) {
    throw new InvoicePdfError(
      "INVALID_HTML",
      "Invoice document is invalid for PDF rendering.",
      400,
    );
  }

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "mlj-invoice-pdf-"));
  const htmlPath = path.join(tmpDir, "invoice.html");
  await fs.promises.writeFile(htmlPath, html, "utf8");

  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
  try {
    try {
      browser = await puppeteer.launch({
        executablePath: chromePath,
        headless: launch.headless,
        args: launch.args,
      });
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err.name : "launch_error", source: launch.source },
        "Invoice PDF browser launch failed",
      );
      throw new InvoicePdfError(
        "LAUNCH_FAILED",
        "Invoice PDF is temporarily unavailable. Please try again or use Print Invoice.",
        503,
        err,
      );
    }

    const page = await browser.newPage();
    // Prefer "load" over "networkidle0": optional remote logo fetches must not hang PDF generation.
    const fileUrl = `file://${htmlPath.replace(/\\/g, "/")}`;
    try {
      await page.goto(fileUrl, { waitUntil: "load", timeout: 45_000 });
    } catch {
      await page.goto(fileUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
    }
    await page.evaluate(`(async () => {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const images = Array.from(document.images);
      await Promise.all(images.map((img) => img.complete ? Promise.resolve() : new Promise((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      })));
    })()`);

    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });

    const buffer = Buffer.from(pdf);
    if (buffer.length < 100 || buffer.subarray(0, 5).toString("utf8") !== "%PDF-") {
      throw new InvoicePdfError(
        "RENDER_FAILED",
        "Invoice PDF could not be generated. Please try again.",
        500,
      );
    }

    logger.info(
      { bytes: buffer.length, chrome: path.basename(chromePath), source: launch.source },
      "Invoice print-to-PDF complete",
    );
    return { pdf: buffer, chromePath, bytes: buffer.length };
  } catch (err) {
    if (err instanceof InvoicePdfError) throw err;
    logger.error({ err: err instanceof Error ? err.name : "render_error" }, "Invoice PDF render failed");
    throw new InvoicePdfError(
      "RENDER_FAILED",
      "Invoice PDF could not be generated. Please try again.",
      500,
      err,
    );
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch {
        /* ignore */
      }
    }
    try {
      await fs.promises.rm(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}
