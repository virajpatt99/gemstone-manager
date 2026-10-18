/**
 * Production-aligned Vite build entry.
 * Matches render.yaml: PORT=5173 BASE_PATH=/ pnpm --filter @workspace/jewelry-shop build
 * Does not weaken vite.config.ts validation — sets documented defaults only when unset.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Documented Render / monorepo production build values (render.yaml buildCommand). */
if (!process.env.PORT?.trim()) process.env.PORT = "5173";
if (!process.env.BASE_PATH?.trim()) process.env.BASE_PATH = "/";

function resolveViteBin() {
  const localBin = path.join(packageRoot, "node_modules", "vite", "bin", "vite.js");
  if (fs.existsSync(localBin)) return localBin;
  const require = createRequire(path.join(packageRoot, "package.json"));
  try {
    return require.resolve("vite/bin/vite.js");
  } catch {
    return null;
  }
}

const viteBin = resolveViteBin();
if (!viteBin) {
  console.error("Could not resolve vite. Run pnpm install from the repo root.");
  process.exit(1);
}

const child = spawn(
  process.execPath,
  [viteBin, "build", "--config", "vite.config.ts"],
  {
    cwd: packageRoot,
    env: process.env,
    stdio: "inherit",
  },
);

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
