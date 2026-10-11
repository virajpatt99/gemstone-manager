/**
 * Spawn API on a dedicated port (default 8081) for verify DB tests.
 * Does not stop or replace an existing process on :8080.
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectionStringForLocalPool } from "./business-ref-local-db.mjs";
import { EXPECTED_BIZREF_DB } from "./win32-port-listener.mjs";
import { fetchApiHealthz } from "./ensure-bizref-verify-api.mjs";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(scriptsDir, "..", "..");
const apiPackageRoot = path.join(repoRoot, "artifacts", "api-server");

function mergeVerifyDatabaseUrl() {
  const base =
    process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim() ||
    "postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify";
  const mergeScript = path.join(scriptsDir, "..", "merge-local-database-url.mjs");
  const merged = execFileSync(process.execPath, [mergeScript], {
    encoding: "utf8",
    env: { ...process.env, GEMSTONE_LOCAL_DATABASE_URL: base },
    cwd: repoRoot,
  }).trim();
  if (!merged) throw new Error("merge-local-database-url.mjs returned empty DATABASE_URL");
  const u = new URL(merged.replace(/^postgres:/, "postgresql:"));
  if (!["127.0.0.1", "localhost", "::1"].includes(u.hostname.toLowerCase())) {
    throw new Error(`Refusing non-local DATABASE_URL host: ${u.hostname}`);
  }
  if (u.pathname.replace(/^\//, "") !== EXPECTED_BIZREF_DB) {
    throw new Error(`Refusing DATABASE_URL database: ${u.pathname}`);
  }
  return connectionStringForLocalPool(merged);
}

function ensureApiBuilt() {
  const distEntry = path.join(apiPackageRoot, "dist", "index.mjs");
  if (fs.existsSync(distEntry)) {
    console.log("isolated_api: using existing api-server dist build");
    return;
  }
  console.log("isolated_api: building api-server (one-time)...");
  execFileSync(process.execPath, ["./build.mjs"], {
    cwd: apiPackageRoot,
    stdio: "inherit",
    env: { ...process.env, NODE_ENV: "development" },
  });
}

/**
 * @param {number} [port]
 * @returns {Promise<{ pid: number, port: number, baseUrl: string }>}
 */
export async function spawnIsolatedVerifyApi(port = 8081) {
  const databaseUrl = mergeVerifyDatabaseUrl();
  ensureApiBuilt();

  const env = {
    ...process.env,
    GEMSTONE_LOCAL_API: "1",
    DATABASE_URL: databaseUrl,
    NODE_ENV: "development",
    PORT: String(port),
  };
  delete env.BUSINESS_REF_DRY_RUN_DATABASE_URL;

  const runScript = path.join(apiPackageRoot, "scripts", "run.mjs");
  const spawnOpts = {
    cwd: apiPackageRoot,
    env,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  };

  console.log(`isolated_api: spawning on :${port} with database=${EXPECTED_BIZREF_DB}`);
  const child = spawn(process.execPath, [runScript], spawnOpts);

  if (!child.pid) throw new Error("Failed to spawn isolated verify API");
  child.unref();

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 120_000;
  let last = null;
  let polls = 0;
  while (Date.now() < deadline) {
    last = await fetchApiHealthz(baseUrl);
    polls += 1;
    if (last.ok && last.body?.database === EXPECTED_BIZREF_DB) {
      console.log(`isolated_api: ready on :${port} (healthz ok after ${polls} polls)`);
      return { pid: child.pid, port, baseUrl };
    }
    if (polls === 1 || polls % 10 === 0) {
      console.log(
        `isolated_api: waiting for :${port} (database=${last?.body?.database ?? "?"}, status=${last?.status ?? 0})`,
      );
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  stopIsolatedVerifyApi(child.pid);
  throw new Error(
    `Isolated API on :${port} did not report ${EXPECTED_BIZREF_DB} within 120s (last database=${last?.body?.database ?? "?"}, status=${last?.status ?? 0})`,
  );
}

export function stopIsolatedVerifyApi(pid) {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      process.kill(pid, "SIGTERM");
    }
  } catch {
    /* already stopped */
  }
}
