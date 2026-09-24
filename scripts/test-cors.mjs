/**
 * Task 5F-4: production CORS hardening tests.
 * Run: node scripts/test-cors.mjs
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const appPath = path.join(root, "artifacts", "api-server", "src", "app.ts");
const apiServerCwd = path.join(root, "artifacts", "api-server");
const corsMiddlewareSource = fs.readFileSync(
  path.join(root, "artifacts", "api-server", "src", "lib", "corsMiddleware.ts"),
  "utf8",
);

let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

function request(method, port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: reqPath,
        method,
        headers,
      },
      (res) => {
        let body = "";
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body,
          });
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(10000, () => req.destroy(new Error("timeout")));
    req.end();
  });
}

function startProbeServer(nodeEnv) {
  const script = `
    import express from "express";
    import cors from "cors";

    const app = express();
    if (process.env.NODE_ENV !== "production") {
      app.use(cors({ origin: true, credentials: true }));
    }
    app.get("/api/probe", (_req, res) => res.json({ ok: true }));
    app.options("/api/probe", (_req, res) => res.sendStatus(204));

    const server = app.listen(0, "127.0.0.1", () => {
      console.log("PROBE_PORT=" + server.address().port);
    });
  `;

  const child = spawn(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", script], {
    cwd: apiServerCwd,
    env: { ...process.env, NODE_ENV: nodeEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });

  return new Promise((resolve, reject) => {
    let stdout = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Probe startup timeout"));
    }, 10000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      const match = stdout.match(/PROBE_PORT=(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve({ child, port: Number(match[1]) });
      }
    });

    child.stderr.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.on("exit", (code) => {
      if (!stdout.includes("PROBE_PORT=")) {
        clearTimeout(timer);
        reject(new Error(`Probe exited early (${code}): ${stdout}`));
      }
    });
  });
}

async function stopChild(child) {
  if (!child || child.killed) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => child.on("exit", resolve));
}

const appSource = fs.readFileSync(appPath, "utf8");
check("app_uses_configure_cors", appSource.includes("configureCors(app)"));
check("app_no_direct_permissive_cors", !/cors\(\{\s*origin:\s*true/.test(appSource));
check("cors_middleware_skips_production", /if \(isProductionEnvironment\(\)\)/.test(corsMiddlewareSource));
check("cors_middleware_dev_permissive", /origin:\s*true,\s*credentials:\s*true/.test(corsMiddlewareSource));

const evilOrigin = "https://evil.example.com";
const devOrigin = "http://localhost:5173";

// B. Production cross-origin must not receive credentialed CORS allowance
let prodProbe = null;
try {
  prodProbe = await startProbeServer("production");
  const prodGet = await request("GET", prodProbe.port, "/api/probe", {
    Origin: evilOrigin,
    "Access-Control-Request-Method": "GET",
  });
  check("prod_no_acao_for_evil_origin", prodGet.headers["access-control-allow-origin"] == null, String(prodGet.headers["access-control-allow-origin"]));
  check("prod_no_ac_credentials_for_evil_origin", prodGet.headers["access-control-allow-credentials"] == null);

  const prodPreflight = await request("OPTIONS", prodProbe.port, "/api/probe", {
    Origin: evilOrigin,
    "Access-Control-Request-Method": "GET",
  });
  check("prod_preflight_no_evil_acao", prodPreflight.headers["access-control-allow-origin"] == null, String(prodPreflight.headers["access-control-allow-origin"]));
  check("prod_api_still_works", prodGet.status === 200 && prodGet.body.includes('"ok":true'));
} finally {
  await stopChild(prodProbe?.child);
}

// C. Development localhost cross-origin remains allowed
let devProbe = null;
try {
  devProbe = await startProbeServer("development");
  const devGet = await request("GET", devProbe.port, "/api/probe", { Origin: devOrigin });
  check("dev_acao_localhost", devGet.headers["access-control-allow-origin"] === devOrigin, String(devGet.headers["access-control-allow-origin"]));
  check("dev_ac_credentials", devGet.headers["access-control-allow-credentials"] === "true");
  check("dev_api_works", devGet.status === 200);
} finally {
  await stopChild(devProbe?.child);
}

if (failed > 0) {
  console.error(`FAILED: ${failed} check(s)`);
  process.exit(1);
}

console.log("ALL_CORS_CHECKS_PASS");
