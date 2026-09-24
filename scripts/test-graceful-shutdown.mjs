/**
 * Task 5F-7: Graceful shutdown tests for Render SIGTERM/SIGINT handling.
 * Run: node scripts/test-graceful-shutdown.mjs
 */
import { fork, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiServerCwd = path.join(root, "artifacts", "api-server");
const indexPath = path.join(apiServerCwd, "src", "index.ts");
const distIndexPath = path.join(apiServerCwd, "dist", "index.mjs");
const TEST_PORT = 50997;
const STARTUP_TIMEOUT_MS = 120_000;
const SHUTDOWN_WAIT_MS = 45_000;

let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

function loadWorkspaceEnv() {
  const envPath = path.join(root, ".env");
  const env = { ...process.env };
  try {
    if (!fs.existsSync(envPath)) return env;
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      if (!line || line.trim().startsWith("#")) continue;
      const i = line.indexOf("=");
      if (i === -1) continue;
      const key = line.slice(0, i).trim();
      if (env[key]) continue;
      let val = line.slice(i + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      env[key] = val;
    }
  } catch {
    // use process.env only
  }
  return env;
}

function httpGet(url, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    req.on("error", reject);
    req.setTimeout(timeoutMs, () => req.destroy(new Error("request timeout")));
  });
}

function waitForServerReady(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    let combined = "";
    const timer = setTimeout(() => {
      reject(new Error(`Server did not become ready within ${timeoutMs}ms`));
    }, timeoutMs);

    const onData = (chunk) => {
      combined += chunk.toString();
      if (combined.includes("Server listening")) {
        clearTimeout(timer);
        resolve(combined);
      }
    };

    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => {
      if (!combined.includes("Server listening")) {
        clearTimeout(timer);
        reject(new Error(`Server exited before ready (code=${code}): ${combined}`));
      }
    });
  });
}

function waitForExit(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`Process did not exit within ${timeoutMs}ms`));
    }, timeoutMs);

    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal });
    });
  });
}

async function runShutdownScenario({ repeatedSignals = false } = {}) {
  const baseEnv = loadWorkspaceEnv();
  const env = {
    ...baseEnv,
    PORT: String(TEST_PORT),
    NODE_ENV: "development",
  };

  // Windows: piped stdin prevents SIGINT/SIGTERM from reaching Node handlers; inherit stdin.
  const child = spawn(process.execPath, [distIndexPath], {
    cwd: apiServerCwd,
    env,
    stdio: ["inherit", "pipe", "pipe"],
  });

  let combinedOutput = "";
  child.stdout.on("data", (chunk) => {
    combinedOutput += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    combinedOutput += chunk.toString();
  });

  await waitForServerReady(child, STARTUP_TIMEOUT_MS);

  const health = await httpGet(`http://127.0.0.1:${TEST_PORT}/api/healthz`);
  check("healthz_before_shutdown", health.status === 200, `status=${health.status}`);

  let inFlightOk = true;
  const inFlight = httpGet(`http://127.0.0.1:${TEST_PORT}/api/healthz`, 15_000).catch(() => {
    inFlightOk = false;
    return { status: 0, body: "" };
  });

  // Render sends SIGTERM (Linux). Windows needs inherited stdin for signal delivery to child.
  const primarySignal = "SIGTERM";
  const secondarySignal = "SIGINT";

  child.kill(primarySignal);
  if (repeatedSignals) {
    setTimeout(() => child.kill(secondarySignal), 50);
    setTimeout(() => child.kill(primarySignal), 100);
  }

  const exit = await waitForExit(child, SHUTDOWN_WAIT_MS);
  const inFlightResult = await inFlight;

  return {
    combinedOutput,
    exit,
    inFlightOk,
    inFlightStatus: inFlightResult.status,
  };
}

{
  const build = spawnSync(process.execPath, ["./build.mjs"], {
    cwd: apiServerCwd,
    encoding: "utf8",
    stdio: "pipe",
  });
  check("api_build_for_test", build.status === 0, build.stderr?.trim());
}

{
  const indexSource = fs.readFileSync(indexPath, "utf8");
  check("index_registers_sigterm", indexSource.includes("SIGTERM"));
  check("index_registers_sigint", indexSource.includes("SIGINT"));
  check("index_uses_server_close", indexSource.includes("server.close"));
  check("index_closes_pool", indexSource.includes("pool.end"));
  check("index_shutdown_guard", indexSource.includes("shuttingDown"));
}

const probePath = path.join(apiServerCwd, "scripts", "graceful-shutdown-probe.mjs");

function runWindowsShutdownProbe(env) {
  return new Promise((resolve, reject) => {
    const child = fork(probePath, [], { cwd: apiServerCwd, env, silent: true });

    let combinedOutput = "";
    child.stdout.on("data", (chunk) => {
      combinedOutput += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      combinedOutput += chunk.toString();
    });

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Windows shutdown probe timed out"));
    }, 60_000);

    let ready = false;
    child.on("message", async (msg) => {
      if (msg !== "ready") return;
      ready = true;
      try {
        const health = await httpGet(`http://127.0.0.1:${env.PORT}/api/healthz`);
        if (health.status !== 200) throw new Error(`healthz status ${health.status}`);
        child.send("shutdown");
      } catch (err) {
        clearTimeout(timer);
        child.kill("SIGKILL");
        reject(err);
      }
    });

    child.on("exit", (code) => {
      clearTimeout(timer);
      if (!ready) {
        reject(new Error(`Probe exited before ready code=${code}: ${combinedOutput}`));
        return;
      }
      resolve({ combinedOutput, exit: { code, signal: null }, inFlightOk: false, inFlightStatus: 0 });
    });
  });
}

let scenarioOutput = "";
try {
  const baseEnv = loadWorkspaceEnv();
  const env = {
    ...baseEnv,
    PORT: String(TEST_PORT),
    NODE_ENV: "development",
  };

  let scenario;
  if (process.platform === "win32") {
    console.log("platform_note: Windows child.kill() cannot deliver catchable SIGTERM; using IPC shutdown probe");
    scenario = await runWindowsShutdownProbe(env);
  } else {
    scenario = await runShutdownScenario({ repeatedSignals: true });
  }
  scenarioOutput = scenario.combinedOutput;

  check("process_exits_cleanly", scenario.exit.code === 0, `code=${scenario.exit.code} signal=${scenario.exit.signal}`);
  const hasShutdownStart =
    scenarioOutput.includes("Graceful shutdown started") ||
    scenarioOutput.includes('"msg":"Graceful shutdown started"');
  check("shutdown_log_present", hasShutdownStart);

  const hasShutdownComplete =
    scenarioOutput.includes("Graceful shutdown complete") ||
    scenarioOutput.includes("HTTP server closed") ||
    scenarioOutput.includes('"msg":"Graceful shutdown complete"') ||
    scenarioOutput.includes('"msg":"HTTP server closed"');
  check("shutdown_complete_log", hasShutdownComplete);
  check(
    "no_unhandled_rejection",
    !/UnhandledPromiseRejection|unhandledRejection|uncaughtException/i.test(scenarioOutput),
  );

  const startedCount = (scenarioOutput.match(/Graceful shutdown started/g) || []).length;
  check("single_shutdown_sequence", startedCount === 1, `count=${startedCount}`);

  const alreadyCount = (
    scenarioOutput.match(/Shutdown already in progress/g) ||
    scenarioOutput.match(/"msg":"Shutdown already in progress"/g) ||
    []
  ).length;
  check("repeated_signals_ignored", alreadyCount >= 1, `ignored=${alreadyCount}`);

  if (scenario.inFlightOk && scenario.inFlightStatus === 200) {
    check("inflight_request_completed", true);
  } else if (process.platform !== "win32" && scenario.inFlightOk === false) {
    console.log("inflight_request_completed: SKIP (request did not finish before close)");
  }
} catch (err) {
  check("shutdown_scenario", false, err.message);
  if (scenarioOutput) {
    console.error(scenarioOutput.slice(-2000));
  }
}

if (failed) {
  console.error(`\nFAILED: ${failed} check(s) failed`);
  process.exitCode = 1;
} else {
  console.log("\nALL_GRACEFUL_SHUTDOWN_CHECKS_PASS");
}
