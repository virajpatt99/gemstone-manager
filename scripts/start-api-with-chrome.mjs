/**
 * Production start helper: resolve Chromium into CHROME_PATH when unset,
 * then start the API. Prefers render-chromium/executable-path.txt from build.
 *
 *   node scripts/start-api-with-chrome.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function findChrome(cacheRoot) {
  const names =
    process.platform === "win32"
      ? ["chrome.exe", "chrome-headless-shell.exe"]
      : ["chrome", "chrome-headless-shell", "google-chrome", "chromium"];
  if (!fs.existsSync(cacheRoot)) return null;
  const stack = [cacheRoot];
  let n = 0;
  while (stack.length && n < 8000) {
    const dir = stack.pop();
    n += 1;
    let entries;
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
      } else if (ent.isFile() && names.includes(ent.name)) {
        return full;
      }
    }
  }
  return null;
}

function resolveFromMarker() {
  const marker = path.join(root, "render-chromium", "executable-path.txt");
  if (!fs.existsSync(marker)) return null;
  try {
    const rel = fs.readFileSync(marker, "utf8").trim().split(/\r?\n/)[0]?.trim();
    if (!rel) return null;
    const abs = path.resolve(root, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
  } catch {
    /* ignore */
  }
  return null;
}

function discoverChrome() {
  const stableUnix = path.join(root, "render-chromium", "chrome");
  const stableWin = path.join(root, "render-chromium", "chrome.exe");
  return (
    resolveFromMarker()
    || (fs.existsSync(stableUnix) ? stableUnix : null)
    || (fs.existsSync(stableWin) ? stableWin : null)
    || findChrome(path.join(root, "render-chromium"))
    || findChrome(process.env.PUPPETEER_CACHE_DIR || "")
    || findChrome(path.join(root, ".chrome"))
    || findChrome(path.join(root, ".cache", "puppeteer"))
  );
}

const envChrome = process.env.CHROME_PATH?.trim() || process.env.PUPPETEER_EXECUTABLE_PATH?.trim() || "";
if (!envChrome) {
  const found = discoverChrome();
  if (found) {
    process.env.CHROME_PATH = found;
    console.log(`CHROME_PATH resolved (${path.basename(found)})`);
  } else {
    console.warn(
      "CHROME_PATH unset and no render-chromium / .chrome cache found — invoice PDF will return 503 until Chromium is installed.",
    );
  }
} else if (!fs.existsSync(envChrome)) {
  // Common after Render redeploys when dashboard CHROME_PATH still points at an old .chrome path.
  console.warn("CHROME_PATH is set but missing at runtime; attempting cache discovery…");
  const found = discoverChrome();
  if (found) {
    process.env.CHROME_PATH = found;
    console.log(`CHROME_PATH recovered from cache (${path.basename(found)})`);
  } else {
    console.warn("CHROME_PATH recovery failed — invoice PDF will return 503 (CHROME_MISSING).");
  }
} else {
  console.log(`CHROME_PATH using env (${path.basename(envChrome)})`);
}

const entry = path.join(root, "artifacts/api-server/dist/index.mjs");
if (!fs.existsSync(entry)) {
  console.error(`Missing API build output: ${entry}`);
  process.exit(1);
}

const child = spawn(process.execPath, [entry], {
  cwd: root,
  env: process.env,
  stdio: "inherit",
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
