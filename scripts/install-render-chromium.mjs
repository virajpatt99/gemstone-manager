/**
 * Build-time Chromium install for Render (puppeteer-core needs a real browser).
 * Writes under .chrome/ (gitignored). Safe to re-run; does not fail local builds
 * when system Chrome already exists.
 *
 *   node scripts/install-render-chromium.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = path.join(root, ".chrome");
fs.mkdirSync(cacheDir, { recursive: true });

console.log(`Installing Chrome for Testing into ${cacheDir} …`);
const npxBin = process.platform === "win32" ? "npx.cmd" : "npx";
const npx = spawnSync(
  npxBin,
  ["--yes", "@puppeteer/browsers@2.10.2", "install", "chrome@stable", `--path=${cacheDir}`],
  { cwd: root, encoding: "utf8", shell: process.platform === "win32" },
);
process.stdout.write(npx.stdout || "");
process.stderr.write(npx.stderr || "");

if (npx.status !== 0) {
  console.error(
    "WARN: Chromium install via @puppeteer/browsers failed. "
      + "Local machines can use system Chrome. Render builds should retry or set CHROME_PATH.",
  );
  // Non-zero only when explicitly required (Render CI sets REQUIRE_RENDER_CHROME=1).
  if (process.env.REQUIRE_RENDER_CHROME === "1") process.exit(1);
  process.exit(0);
}

console.log("Chromium install complete under .chrome/");
process.exit(0);
