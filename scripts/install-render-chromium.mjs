/**
 * Build-time Chromium install for Render (puppeteer-core needs a real browser).
 *
 * Installs under a NON-hidden project path (`render-chromium/`) so Render's
 * build→runtime handoff keeps the browser. Hidden caches like `/opt/render/.cache`
 * and sometimes `.chrome/` are not reliably available at start.
 *
 * Writes `render-chromium/executable-path.txt` (repo-relative path) for startup.
 *
 *   REQUIRE_RENDER_CHROME=1 node scripts/install-render-chromium.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** Non-hidden: survives Render deploy packaging better than `.chrome/`. */
const cacheDir = path.join(root, "render-chromium");
const markerRel = "render-chromium/executable-path.txt";
const markerAbs = path.join(root, markerRel);

fs.mkdirSync(cacheDir, { recursive: true });

function findChromeExecutable(cacheRoot) {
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

function ensureExecutable(filePath) {
  if (process.platform === "win32") return;
  try {
    fs.chmodSync(filePath, 0o755);
  } catch {
    /* best-effort */
  }
}

console.log(`Installing Chrome for Testing into ${cacheDir} …`);
const npxBin = process.platform === "win32" ? "npx.cmd" : "npx";
const npx = spawnSync(
  npxBin,
  ["--yes", "@puppeteer/browsers@2.10.2", "install", "chrome@stable", `--path=${cacheDir}`],
  {
    cwd: root,
    encoding: "utf8",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      // Keep downloads inside the project tree (not /opt/render/.cache).
      PUPPETEER_CACHE_DIR: cacheDir,
      PUPPETEER_DOWNLOAD_PATH: cacheDir,
    },
  },
);
process.stdout.write(npx.stdout || "");
process.stderr.write(npx.stderr || "");

if (npx.status !== 0) {
  console.error(
    "WARN: Chromium install via @puppeteer/browsers failed. "
      + "Local machines can use system Chrome. Render builds should retry or set CHROME_PATH.",
  );
  if (process.env.REQUIRE_RENDER_CHROME === "1") process.exit(1);
  process.exit(0);
}

const found = findChromeExecutable(cacheDir);
if (!found) {
  console.error(`ERROR: Chrome install reported success but no browser binary under ${cacheDir}`);
  if (process.env.REQUIRE_RENDER_CHROME === "1") process.exit(1);
  process.exit(0);
}

ensureExecutable(found);

// Stable entrypoint so runtime does not depend on nested chrome/<rev>/chrome-linux64/ paths.
const stableName = process.platform === "win32" ? "chrome.exe" : "chrome";
const stableAbs = path.join(cacheDir, stableName);
try {
  if (fs.existsSync(stableAbs)) fs.unlinkSync(stableAbs);
} catch {
  /* best-effort */
}
try {
  fs.symlinkSync(found, stableAbs, "file");
  ensureExecutable(stableAbs);
} catch {
  // Symlink can fail on some filesystems; copy as fallback (larger but reliable).
  fs.copyFileSync(found, stableAbs);
  ensureExecutable(stableAbs);
}

const stableRel = path.relative(root, stableAbs).split(path.sep).join("/");
const nestedRel = path.relative(root, found).split(path.sep).join("/");
const markerBody = `${stableRel}\n# nested: ${nestedRel}\n`;
fs.writeFileSync(markerAbs, markerBody, "utf8");

let bytes = 0;
try {
  bytes = fs.statSync(stableAbs).size;
} catch {
  /* ignore */
}
console.log(`Chromium install complete: ${stableRel} (${bytes} bytes)`);
console.log(`Nested binary: ${nestedRel}`);
console.log(`Wrote ${markerRel}`);
process.exit(0);
