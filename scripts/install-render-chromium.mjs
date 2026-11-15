/**
 * Build-time Chromium install for Render (puppeteer-core needs a real browser).
 *
 * Installs under a NON-hidden project path (`render-chromium/`) so Render's
 * build→runtime handoff keeps the browser.
 *
 * Writes `render-chromium/executable-path.txt` with the NESTED real binary path
 * (chrome-linux64/chrome). Do NOT place a root-level `chrome` shim named like
 * the binary — that poisons discovery and breaks Chrome's relative libs.
 *
 *   REQUIRE_RENDER_CHROME=1 node scripts/install-render-chromium.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

removeRootShims();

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

removeRootShims();

const found = findChromeExecutable(cacheDir);
if (!found) {
  console.error(`ERROR: Chrome install reported success but no browser binary under ${cacheDir}`);
  if (process.env.REQUIRE_RENDER_CHROME === "1") process.exit(1);
  process.exit(0);
}

ensureExecutable(found);
const nestedRel = path.relative(root, found).split(path.sep).join("/");
// Marker MUST point at the nested real binary (not a root shim).
fs.writeFileSync(markerAbs, `${nestedRel}\n`, "utf8");

const probe = probeChrome(found);
if (probe.ok) {
  console.log(`Chromium --version OK: ${probe.out.split(/\r?\n/)[0]}`);
} else {
  console.error(
    "ERROR: Chromium binary exists but failed to run (--version). "
      + "Usually missing OS shared libraries on the host. "
      + `status=${probe.status} output=${probe.out.slice(0, 500)}`,
  );
  if (process.env.REQUIRE_RENDER_CHROME === "1") process.exit(1);
  process.exit(0);
}

let bytes = 0;
try {
  bytes = fs.statSync(found).size;
} catch {
  /* ignore */
}
console.log(`Chromium install complete: ${nestedRel} (${bytes} bytes)`);
console.log(`Wrote ${markerRel}`);
process.exit(0);
