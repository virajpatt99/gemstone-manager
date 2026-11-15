/**
 * Production start helper: resolve Chromium into CHROME_PATH when unset,
 * then start the API. Prefers render-chromium/executable-path.txt (nested binary).
 *
 *   node scripts/start-api-with-chrome.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function findChrome(cacheRoot) {
  const names =
    process.platform === "win32"
      ? ["chrome.exe", "chrome-headless-shell.exe"]
      : ["chrome", "chrome-headless-shell", "google-chrome", "chromium"];
  if (!cacheRoot || !fs.existsSync(cacheRoot)) return null;

  const preferred = [];
  const fallback = [];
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
        continue;
      }
      if (!ent.isFile() && !ent.isSymbolicLink()) continue;
      if (!names.includes(ent.name)) continue;
      // Skip cache-root decoys (historical PR #7 shim).
      if (path.dirname(full) === path.resolve(cacheRoot)) continue;
      const norm = full.split(path.sep).join("/");
      if (/chrome-linux64\/chrome$/.test(norm) || /chrome-win64\/chrome\.exe$/i.test(norm)) {
        preferred.push(full);
      } else {
        fallback.push(full);
      }
    }
  }
  return preferred[0] || fallback[0] || null;
}

function resolveFromMarker() {
  const marker = path.join(root, "render-chromium", "executable-path.txt");
  if (!fs.existsSync(marker)) return null;
  try {
    const rel = fs.readFileSync(marker, "utf8").trim().split(/\r?\n/)[0]?.trim();
    if (!rel || rel.startsWith("#")) return null;
    const abs = path.resolve(root, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
  } catch {
    /* ignore */
  }
  return null;
}

function looksLikeLegacyChromeCache(p) {
  const norm = String(p || "").split(path.sep).join("/");
  return norm.includes("/.chrome/") || norm.endsWith("/.chrome") || norm.includes("/.cache/puppeteer/");
}

function discoverChrome() {
  return (
    resolveFromMarker()
    || findChrome(path.join(root, "render-chromium"))
    || findChrome(process.env.PUPPETEER_CACHE_DIR || "")
    || findChrome(path.join(root, ".chrome"))
    || findChrome(path.join(root, ".cache", "puppeteer"))
  );
}

function probeChrome(bin) {
  try {
    const probe = spawnSync(bin, ["--version", "--no-sandbox", "--disable-gpu"], {
      encoding: "utf8",
      timeout: 20_000,
      env: { ...process.env, HOME: process.env.HOME || root },
    });
    const out = `${probe.stdout || ""}${probe.stderr || ""}`.trim().split(/\r?\n/)[0] || "";
    return { ok: probe.status === 0, out };
  } catch (err) {
    return { ok: false, out: err instanceof Error ? err.message : "probe_failed" };
  }
}

const envChrome = process.env.CHROME_PATH?.trim() || process.env.PUPPETEER_EXECUTABLE_PATH?.trim() || "";
const discovered = discoverChrome();

if (!envChrome) {
  if (discovered) {
    process.env.CHROME_PATH = discovered;
    console.log(`CHROME_PATH resolved (${path.basename(path.dirname(discovered))}/${path.basename(discovered)})`);
  } else {
    console.warn(
      "CHROME_PATH unset and no render-chromium cache found — invoice PDF will return 503 until Chromium is installed.",
    );
  }
} else if (!fs.existsSync(envChrome)) {
  console.warn("CHROME_PATH is set but missing at runtime; attempting cache discovery…");
  if (discovered) {
    process.env.CHROME_PATH = discovered;
    console.log(`CHROME_PATH recovered from cache (${path.basename(discovered)})`);
  } else {
    console.warn("CHROME_PATH recovery failed — invoice PDF will return 503 (CHROME_MISSING).");
  }
} else if (looksLikeLegacyChromeCache(envChrome) && discovered && !looksLikeLegacyChromeCache(discovered)) {
  // Prefer durable render-chromium over a stale dashboard override into .chrome/.
  process.env.CHROME_PATH = discovered;
  console.log(
    `CHROME_PATH replaced legacy .chrome override with render-chromium (${path.basename(discovered)})`,
  );
} else {
  process.env.CHROME_PATH = envChrome;
  console.log(`CHROME_PATH using env (${path.basename(envChrome)})`);
}

if (process.env.CHROME_PATH) {
  const probe = probeChrome(process.env.CHROME_PATH);
  if (probe.ok) {
    console.log(`Chromium runtime probe OK: ${probe.out}`);
  } else {
    console.warn(
      `Chromium runtime probe FAILED — PDF may return LAUNCH_FAILED. detail=${probe.out.slice(0, 300)}`,
    );
  }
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
