/**
 * Build-time Chromium install for Render (puppeteer-core needs a real browser).
 *
 * Installs under a NON-hidden project path (`render-chromium/`) so Render's
 * build→runtime handoff keeps the browser.
 *
 * On Linux x64, installs a Chromium bundle with its shared libraries.
 * Writes `render-chromium/executable-path.txt` with the nested executable path.
 *
 *   REQUIRE_RENDER_CHROME=1 node scripts/install-render-chromium.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installRootlessChromium } from "./install-rootless-chromium.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = path.join(root, "render-chromium");
const markerRel = "render-chromium/executable-path.txt";
const markerAbs = path.join(root, markerRel);

fs.mkdirSync(cacheDir, { recursive: true });

/** Prefer nested Chrome-for-Testing layout; skip cache-root decoys named "chrome". */
function findChromeExecutable(cacheRoot) {
  const names =
    process.platform === "win32"
      ? ["chrome.exe", "chrome-headless-shell.exe"]
      : ["chrome", "chrome-headless-shell", "google-chrome", "chromium"];
  if (!fs.existsSync(cacheRoot)) return null;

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
      // Ignore a decoy/shim sitting directly in the cache root.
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

function ensureExecutable(filePath) {
  if (process.platform === "win32") return;
  try {
    fs.chmodSync(filePath, 0o755);
  } catch {
    /* best-effort */
  }
}

/** Remove prior root-level shims that broke discovery/launch after PR #7. */
function removeRootShims() {
  for (const name of ["chrome", "chrome.exe", "chrome-headless-shell", "chrome-headless-shell.exe"]) {
    const p = path.join(cacheDir, name);
    try {
      fs.lstatSync(p);
      fs.unlinkSync(p);
    } catch {
      /* missing or not removable */
    }
  }
}

function probeChrome(bin) {
  const probe = spawnSync(bin, ["--version", "--no-sandbox", "--disable-gpu"], {
    encoding: "utf8",
    timeout: 30_000,
    env: { ...process.env, HOME: process.env.HOME || root },
  });
  const out = `${probe.stdout || ""}${probe.stderr || ""}`.trim();
  return { ok: probe.status === 0, out, status: probe.status };
}

function installChromeForTesting() {
  console.log(`Installing Chrome for Testing into ${cacheDir} …`);
  const npxBin = process.platform === "win32" ? "npx.cmd" : "npx";
  const npx = spawnSync(
    npxBin,
    ["--yes", "@puppeteer/browsers@2.10.2", "install", "chrome@stable", `--path=${cacheDir}`],
    {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: {
        ...process.env,
        PUPPETEER_CACHE_DIR: cacheDir,
        PUPPETEER_DOWNLOAD_PATH: cacheDir,
      },
    },
  );
  if (npx.status !== 0) throw new Error("Chrome for Testing installation failed");

  removeRootShims();
  const found = findChromeExecutable(cacheDir);
  if (!found) throw new Error(`No Chrome for Testing executable in ${cacheDir}`);
  return found;
}

removeRootShims();
fs.rmSync(markerAbs, { force: true });

try {
  const found = process.platform === "linux" && process.arch === "x64"
    ? await installRootlessChromium(cacheDir)
    : installChromeForTesting();
  ensureExecutable(found);

  const probe = probeChrome(found);
  if (!probe.ok) {
    throw new Error(`Chromium --version failed (status ${probe.status}): ${probe.out.slice(0, 500)}`);
  }
  console.log(`Chromium --version OK: ${probe.out.split(/\r?\n/)[0]}`);

  const nestedRel = path.relative(root, found).split(path.sep).join("/");
  fs.writeFileSync(markerAbs, `${nestedRel}\n`, "utf8");
  console.log(`Chromium install complete: ${nestedRel}`);
} catch (err) {
  console.error(`Chromium installation failed: ${err.message}`);
  if (process.env.REQUIRE_RENDER_CHROME === "1") process.exitCode = 1;
}
