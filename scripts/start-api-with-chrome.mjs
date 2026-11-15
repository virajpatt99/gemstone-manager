/**
 * Production start helper: resolve Chromium under .chrome/ into CHROME_PATH when unset,
 * then start the API. Does not hardcode Windows/WSL developer paths.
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
  while (stack.length && n < 4000) {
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

if (!process.env.CHROME_PATH?.trim() && !process.env.PUPPETEER_EXECUTABLE_PATH?.trim()) {
  const found =
    findChrome(path.join(root, ".chrome"))
    || findChrome(path.join(root, ".cache", "puppeteer"));
  if (found) {
    process.env.CHROME_PATH = found;
    console.log(`CHROME_PATH resolved from cache (${path.basename(found)})`);
  } else {
    console.warn(
      "CHROME_PATH unset and no .chrome cache found — invoice PDF will use system Chrome discovery or return 503.",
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
