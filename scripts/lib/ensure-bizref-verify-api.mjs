/**
 * Ensure HTTP API on :8080 uses gemstone_bizref_verify (start or safe restart of workspace dev only).
 */
import { execFileSync, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectionStringForLocalPool } from "./business-ref-local-db.mjs";
import {
  describeWindowsListenPort,
  EXPECTED_BIZREF_DB,
  isWorkspaceApiServerDevListener,
  stopProcessPid,
  waitForPortFree,
} from "./win32-port-listener.mjs";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(scriptsDir, "..", "..");
const API_BASE = "http://127.0.0.1:8080";
const DEFAULT_PORT = 8080;

export async function fetchApiHealthz(baseUrl = API_BASE) {
  try {
    const res = await fetch(`${baseUrl}/api/healthz`, { signal: AbortSignal.timeout(8000) });
    const body = await res.json().catch(() => ({}));
    return { ok: res.status === 200, status: res.status, body };
  } catch (err) {
    return { ok: false, status: 0, body: {}, error: err?.message ?? String(err) };
  }
}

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
  return connectionStringForLocalPool(merged);
}

function databaseTargetSummary(connectionString) {
  try {
    const u = new URL(connectionString.replace(/^postgres:/, "postgresql:"));
    return { host: u.hostname, port: u.port || "5432", database: u.pathname.replace(/^\//, "") };
  } catch {
    return { host: "?", port: "?", database: "?" };
  }
}

function spawnVerifyApiServer(databaseUrl) {
  const env = {
    ...process.env,
    GEMSTONE_LOCAL_API: "1",
    DATABASE_URL: databaseUrl,
    NODE_ENV: "development",
    PORT: String(DEFAULT_PORT),
  };
  delete env.BUSINESS_REF_DRY_RUN_DATABASE_URL;

  /** Windows: npm/pnpm are .cmd shims; spawn without shell throws EINVAL. */
  const npmArgs = ["exec", "--", "pnpm", "--filter", "@workspace/api-server", "dev"];
  const spawnOpts = {
    cwd: repoRoot,
    env,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  };

  let child;
  if (process.platform === "win32") {
    child = spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "npm", ...npmArgs], spawnOpts);
  } else {
    child = spawn("npm", npmArgs, { ...spawnOpts, shell: false });
  }

  child.on("error", (err) => {
    throw new Error(`Failed to spawn verify API dev server: ${err.message}`);
  });
  if (child.pid == null) {
    throw new Error("Failed to spawn verify API dev server (no PID)");
  }
  child.unref();
  return child.pid;
}

async function waitForVerifyHealthz(timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    last = await fetchApiHealthz();
    if (last.ok && last.body?.database === EXPECTED_BIZREF_DB) {
      return last;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  const db = last?.body?.database ?? "(missing)";
  throw new Error(
    `API on :${DEFAULT_PORT} did not report database=${EXPECTED_BIZREF_DB} within ${timeoutMs}ms (last healthz database=${db}, status=${last?.status ?? 0}).`,
  );
}

/**
 * @param {{ allowRestart?: boolean, port?: number }} [options]
 * @returns {Promise<{ action: string, listener?: object, healthz: object }>}
 */
export async function ensureBizrefVerifyApi(options = {}) {
  const port = options.port ?? DEFAULT_PORT;
  const allowRestart = options.allowRestart !== false;

  let listener = describeWindowsListenPort(port);
  let healthz = await fetchApiHealthz();

  if (healthz.ok && healthz.body?.database === EXPECTED_BIZREF_DB) {
    return { action: "already_aligned", listener, healthz };
  }

  const mismatchDetail = healthz.ok
    ? `healthz reports database=${healthz.body?.database ?? "(none)"}, expected ${EXPECTED_BIZREF_DB}.`
    : `healthz not OK (status=${healthz.status}${healthz.error ? `, ${healthz.error}` : ""}).`;

  if (!allowRestart) {
    throw new Error(
      `API/database mismatch on :${port}. ${mismatchDetail} Listener: ${formatListener(listener)}. Re-run with ensure-api enabled or start .\\scripts\\run-local-api-gemstone-bizref-verify.ps1`,
    );
  }

  if (listener) {
    if (!isWorkspaceApiServerDevListener(listener.pid)) {
      throw new Error(
        `Refusing to stop PID ${listener.pid} on :${port} - not confirmed @workspace/api-server dev. ${mismatchDetail} Process: ${listener.processName}. Command: ${listener.commandLine}. Free the port manually or stop only the Gemstone API dev process.`,
      );
    }
    stopProcessPid(listener.pid);
    waitForPortFree(port);
    listener = null;
  }

  let databaseUrl;
  try {
    databaseUrl = mergeVerifyDatabaseUrl();
  } catch (err) {
    throw new Error(
      `${err?.message ?? err} — set PGPASSWORD for local postgres before E2E.`,
    );
  }

  const target = databaseTargetSummary(databaseUrl);
  if (target.database !== EXPECTED_BIZREF_DB) {
    throw new Error(`Refusing to start API: merged DATABASE_URL targets "${target.database}"`);
  }

  console.log(
    `ensure_api: starting @workspace/api-server on :${port} -> ${JSON.stringify({ host: target.host, port: target.port, database: target.database })}`,
  );
  spawnVerifyApiServer(databaseUrl);
  healthz = await waitForVerifyHealthz();
  listener = describeWindowsListenPort(port);
  return { action: listener ? "restarted_verify_api" : "started_verify_api", listener, healthz };
}

function formatListener(listener) {
  if (!listener) return "none";
  return `PID ${listener.pid} (${listener.processName})`;
}
