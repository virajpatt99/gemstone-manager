/**
 * Focused /api/healthz database connectivity tests (Task 5C).
 * Run: node scripts/test-healthz.mjs
 */
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./e2e-helpers.mjs";

loadEnv();

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiServerCwd = path.join(root, "artifacts", "api-server");
const apiServerEntry = path.join(apiServerCwd, "dist", "index.mjs");
const BASE = "http://127.0.0.1:8080/api/healthz";

let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        let json = null;
        try {
          json = JSON.parse(body);
        } catch {
          json = body;
        }
        resolve({ status: res.statusCode, body: json, raw: body });
      });
    });
    req.on("error", reject);
    req.setTimeout(10000, () => {
      req.destroy(new Error("timeout"));
    });
  });
}

function runChildScript(scriptPath, env, listenMarker = "Server listening") {
  const child = spawn(process.execPath, [scriptPath], {
    stdio: ["ignore", "pipe", "pipe"],
    cwd: apiServerCwd,
    env,
  });

  return new Promise((resolve, reject) => {
    let stdout = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Child process startup timeout"));
    }, 90000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      if (listenMarker && stdout.includes(listenMarker)) {
        clearTimeout(timeout);
        resolve({ child, stdout });
      }
    });

    child.stderr.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.on("error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });

    child.on("exit", (code) => {
      if (!listenMarker || !stdout.includes(listenMarker)) {
        clearTimeout(timeout);
        resolve({ child, stdout, exitCode: code });
      }
    });
  });
}

async function probeHealthz503WithBadDb(port) {
  const scriptPath = path.join(apiServerCwd, "scripts", "healthz-503-probe.mjs");
  const result = await runChildScript(scriptPath, {
    ...process.env,
    DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:59998/invalid_health_probe",
    SESSION_SECRET: "test-health-503-probe",
    NODE_ENV: "development",
    HEALTHZ_PROBE_PORT: String(port),
  }, "HEALTHZ_PROBE_READY");
  if (result.exitCode != null) {
    throw new Error(`Healthz 503 probe exited early (${result.exitCode}): ${result.stdout}`);
  }
  const response = await httpGet(`http://127.0.0.1:${port}/api/healthz`);
  await stopChild(result.child);
  return response;
}

async function stopChild(child) {
  if (!child || child.killed) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 3000);
    child.on("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

try {
  // A. DB reachable → HTTP 200
  const live = await httpGet(BASE);
  check("A_db_reachable_200", live.status === 200, `status=${live.status}`);
  check("A_ok_body", live.body?.status === "ok", JSON.stringify(live.body));

  // B. Invalid DATABASE_URL at startup → fail fast (Task 5E), no HTTP listener
  const badPort = 58991;
  const badDbUrl = "postgresql://invalid:invalid@127.0.0.1:59999/invalid_health_test";
  const badStartup = await runChildScript(
    apiServerEntry,
    {
      ...process.env,
      DATABASE_URL: badDbUrl,
      SESSION_SECRET: "test-health-isolated",
      NODE_ENV: "development",
      PORT: String(badPort),
    },
    null,
  );
  check("B_bad_db_startup_exits_non_zero", badStartup.exitCode === 1, `exit=${badStartup.exitCode}`);
  check("B_bad_db_startup_no_listen", !badStartup.stdout.includes("Server listening"));

  // B2. Health route returns 503 when DB probe fails (runtime probe, no full server startup)
  const probePort = 58993;
  const unhealthy = await probeHealthz503WithBadDb(probePort);
  check("B_db_unavailable_503", unhealthy.status === 503, `status=${unhealthy.status}`);
  check("B_unhealthy_body", unhealthy.body?.status === "unhealthy", JSON.stringify(unhealthy.body));

  // C. No internal DB details exposed
  const raw = unhealthy.raw.toLowerCase();
  const forbidden = ["password", "postgresql://", "connection refused", "econnrefused", "stack", "error:"];
  const leaked = forbidden.filter((token) => raw.includes(token));
  check("C_no_internal_details", leaked.length === 0, leaked.join(", ") || "clean");
  check(
    "C_only_status_field",
    unhealthy.body && typeof unhealthy.body === "object" && Object.keys(unhealthy.body).length === 1 && "status" in unhealthy.body,
    JSON.stringify(unhealthy.body),
  );
} catch (err) {
  console.error("TEST_HEALTHZ_FATAL:", err);
  failed += 1;
}

if (failed > 0) {
  console.error(`FAILED: ${failed} check(s)`);
  process.exit(1);
}

console.log("ALL_HEALTHZ_CHECKS_PASS");
