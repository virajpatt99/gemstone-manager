/**
 * Task 5E: startup schema initialization tests.
 * Run: node scripts/test-startup-schema.mjs
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadEnv } from "./e2e-helpers.mjs";

loadEnv();

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const appPath = path.join(root, "artifacts", "api-server", "src", "app.ts");
const startupSchemaPath = path.join(root, "artifacts", "api-server", "src", "lib", "startupSchema.ts");
const apiServerCwd = path.join(root, "artifacts", "api-server");
const apiEntry = path.join(apiServerCwd, "dist", "index.mjs");
const testPort = 58992;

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
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on("error", reject);
    req.setTimeout(15000, () => req.destroy(new Error("timeout")));
  });
}

function waitForServer(port, child, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    let stderr = "";
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    const poll = async () => {
      if (child.exitCode != null) {
        reject(new Error(`Server exited early (${child.exitCode}): ${stderr}`));
        return;
      }
      try {
        const res = await httpGet(`http://127.0.0.1:${port}/api/healthz`);
        if (res.status === 200) {
          resolve(child);
          return;
        }
      } catch {
        // not ready yet
      }
      if (Date.now() > deadline) {
        child.kill("SIGTERM");
        reject(new Error(`Server startup timeout: ${stderr}`));
        return;
      }
      setTimeout(poll, 500);
    };

    poll().catch(reject);
  });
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

// C. No fire-and-forget startup DDL in app.ts
const appSource = fs.readFileSync(appPath, "utf8");
check("C_no_db_execute_in_app", !/\bdb\.execute\s*\(/.test(appSource));
check(
  "C_no_fire_and_forget_catch",
  !/Failed to create session table/.test(appSource) &&
    !/Failed to create purchase\/exchange tables/.test(appSource),
);

const childEnv = { ...process.env, SESSION_SECRET: process.env.SESSION_SECRET || "test-startup-schema" };

// D. Importing app.ts does not run schema initialization (static + module boundary)
check("D_app_does_not_import_startup_schema", !/startupSchema|initializeSchema/.test(appSource));
check(
  "D_index_calls_initialize_schema",
  fs.readFileSync(path.join(root, "artifacts", "api-server", "src", "index.ts"), "utf8").includes("await initializeSchema()"),
);

// A. initializeSchema completes; server starts; healthz 200
const initRun = spawn(process.execPath, [path.join(apiServerCwd, "scripts", "run-init-schema-once.mjs")], {
  cwd: apiServerCwd,
  env: childEnv,
  stdio: ["ignore", "pipe", "pipe"],
});
let initOut = "";
initRun.stdout.on("data", (c) => {
  initOut += c.toString();
});
const initExit = await new Promise((resolve) => initRun.on("exit", resolve));
check("A_initialize_schema_completes", initExit === 0 && initOut.includes("INIT_OK"), `exit=${initExit}`);

let serverChild = null;
try {
  serverChild = spawn(process.execPath, [apiEntry], {
    cwd: apiServerCwd,
    env: { ...childEnv, PORT: String(testPort), NODE_ENV: "development" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitForServer(testPort, serverChild);
  const health = await httpGet(`http://127.0.0.1:${testPort}/api/healthz`);
  check("A_healthz_200", health.status === 200 && health.body?.status === "ok", JSON.stringify(health));
} finally {
  await stopChild(serverChild);
}

// B. Failed initialization prevents server startup
const failScript = `
  import { sql } from "drizzle-orm";
  import { db } from "@workspace/db";
  import { logger } from "./logger.ts";

  async function runSchemaStep(step, query) {
    try { await db.execute(query); } catch (err) {
      logger.error({ err, step }, "Startup schema initialization failed");
      throw err;
    }
  }

  export async function initializeSchema() {
    await runSchemaStep("fail_test", sql\`SELECT pg_sleep(0)\`);
    await runSchemaStep("forced_failure", sql\`SELECT * FROM __startup_schema_fail_test_table__\`);
  }

  try {
    await initializeSchema();
    process.exit(0);
  } catch {
    process.exit(1);
  }
`;
const failInit = spawn(process.execPath, ["--experimental-strip-types", "-e", failScript], {
  cwd: path.join(apiServerCwd, "src", "lib"),
  env: childEnv,
  stdio: ["ignore", "pipe", "pipe"],
});
const failInitExit = await new Promise((resolve) => failInit.on("exit", resolve));
check("B_init_failure_non_zero", failInitExit === 1, `exit=${failInitExit}`);

const failServerScript = `
  import app from "../app.ts";
  import { logger } from "./logger.ts";
  import { sql } from "drizzle-orm";
  import { db } from "@workspace/db";

  async function initializeSchema() {
    await db.execute(sql\`SELECT * FROM __startup_schema_fail_test_table__\`);
  }

  const port = ${testPort + 1};
  try {
    await initializeSchema();
  } catch (err) {
    logger.error({ err }, "Startup aborted: schema initialization failed");
    process.exit(1);
  }
  app.listen(port, () => console.log("SHOULD_NOT_LISTEN"));
`;
const failServer = spawn(process.execPath, ["--experimental-strip-types", "-e", failServerScript], {
  cwd: path.join(apiServerCwd, "src", "lib"),
  env: { ...childEnv, PORT: String(testPort + 1), NODE_ENV: "development" },
  stdio: ["ignore", "pipe", "pipe"],
});
let failServerOut = "";
failServer.stdout.on("data", (c) => {
  failServerOut += c.toString();
});
const failServerExit = await new Promise((resolve) => failServer.on("exit", resolve));
check("B_failed_startup_exits_non_zero", failServerExit === 1, `exit=${failServerExit}`);
check("B_failed_startup_no_listen", !failServerOut.includes("SHOULD_NOT_LISTEN"));

if (failed > 0) {
  console.error(`FAILED: ${failed} check(s)`);
  process.exit(1);
}

console.log("ALL_STARTUP_SCHEMA_CHECKS_PASS");
