/**
 * Task 5F-1: Express trust proxy configuration tests.
 * Run: node scripts/test-trust-proxy.mjs
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const appPath = path.join(root, "artifacts", "api-server", "src", "app.ts");
const apiServerCwd = path.join(root, "artifacts", "api-server");

let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

function httpGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers }, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode, body });
        }
      });
    });
    req.on("error", reject);
    req.setTimeout(10000, () => req.destroy(new Error("timeout")));
  });
}

function startProbeServer() {
  const probeScript = `
import express from "express";

const app = express();
app.set("trust proxy", 1);

app.get("/probe", (req, res) => {
  res.json({ secure: req.secure, protocol: req.protocol });
});

const server = app.listen(0, "127.0.0.1", () => {
  const port = server.address().port;
  console.log("PROBE_PORT=" + port);
});
`;

  const child = spawn(process.execPath, ["--input-type=module", "-e", probeScript], {
    cwd: apiServerCwd,
    stdio: ["ignore", "pipe", "pipe"],
  });

  return new Promise((resolve, reject) => {
    let stdout = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Probe server startup timeout"));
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

// Static: trust proxy configured before session middleware in app.ts
const appSource = fs.readFileSync(appPath, "utf8");
const trustProxyIndex = appSource.indexOf('app.set("trust proxy", 1)');
const sessionIndex = appSource.indexOf("session({");
check("static_trust_proxy_present", trustProxyIndex !== -1);
check("static_trust_proxy_before_session", trustProxyIndex !== -1 && sessionIndex !== -1 && trustProxyIndex < sessionIndex);

// Runtime: trust proxy 1 yields req.secure === true with X-Forwarded-Proto: https
let probeChild = null;
try {
  const probe = await startProbeServer();
  probeChild = probe.child;
  const res = await httpGet(`http://127.0.0.1:${probe.port}/probe`, { "X-Forwarded-Proto": "https" });
  check("runtime_secure_true", res.body?.secure === true, JSON.stringify(res.body));
  check("runtime_protocol_https", res.body?.protocol === "https", JSON.stringify(res.body));
} finally {
  await stopChild(probeChild);
}

if (failed > 0) {
  console.error(`FAILED: ${failed} check(s)`);
  process.exit(1);
}

console.log("ALL_TRUST_PROXY_CHECKS_PASS");
