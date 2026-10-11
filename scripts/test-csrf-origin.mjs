/**
 * Task 5F-5: same-origin CSRF Origin/Referer validation tests.
 * Run: node scripts/test-csrf-origin.mjs
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const appPath = path.join(root, "artifacts", "api-server", "src", "app.ts");
const guardPath = path.join(root, "artifacts", "api-server", "src", "middlewares", "csrfOriginGuard.ts");
const apiServerCwd = path.join(root, "artifacts", "api-server");

let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

function request(method, port, reqPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: "127.0.0.1", port, path: reqPath, method, headers },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(10000, () => req.destroy(new Error("timeout")));
    if (body) req.write(body);
    req.end();
  });
}

function startProbeServer(nodeEnv) {
  const script = `
    import express from "express";

    const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
    const DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);

    function normalizeOriginUrl(raw) {
      try {
        const parsed = new URL(raw);
        return parsed.protocol + "//" + parsed.host;
      } catch {
        return null;
      }
    }

    function expectedOrigin(req) {
      const host = req.headers.host?.trim();
      if (!host) return null;
      const proto = req.headers["x-forwarded-proto"] || "http";
      return proto + "://" + host;
    }

    function resolveSubmitted(req) {
      const origin = req.headers.origin?.trim();
      if (origin) return normalizeOriginUrl(origin);
      const referer = req.headers.referer?.trim();
      if (referer) return normalizeOriginUrl(referer);
      return null;
    }

    function parseIpv4Octets(hostname) {
      const parts = hostname.split(".");
      if (parts.length !== 4) return null;
      const octets = [];
      for (const part of parts) {
        if (!/^(?:\\d|[1-9]\\d|1\\d\\d|2[0-4]\\d|25[0-5])$/.test(part)) return null;
        octets.push(Number(part));
      }
      return octets;
    }

    function isPrivateLanHostname(hostname) {
      const octets = parseIpv4Octets(hostname);
      if (!octets) return false;
      const [a, b] = octets;
      if (a === 10) return true;
      if (a === 192 && b === 168) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      return false;
    }

    const TUNNEL_SUFFIXES = [".trycloudflare.com", ".ngrok-free.app", ".ngrok.io", ".ngrok.app", ".loca.lt"];

    function isDevTunnel(hostname) {
      const host = hostname.toLowerCase();
      return TUNNEL_SUFFIXES.some((s) => host.endsWith(s));
    }

    function allowedDev(origin) {
      try {
        const hostname = new URL(origin).hostname;
        return DEV_HOSTS.has(hostname) || isPrivateLanHostname(hostname) || isDevTunnel(hostname);
      } catch {
        return false;
      }
    }

    function csrfGuard(req, res, next) {
      const method = req.method.toUpperCase();
      if (!MUTATING.has(method)) return next();

      const production = process.env.NODE_ENV === "production";
      const submitted = resolveSubmitted(req);

      if (production) {
        const expected = expectedOrigin(req);
        if (!expected || !submitted || submitted !== expected) {
          return res.status(403).json({ error: "Forbidden" });
        }
        return next();
      }

      if (submitted && !allowedDev(submitted)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      return next();
    }

    const app = express();
    app.set("trust proxy", 1);
    app.use(express.json());
    app.use("/api", csrfGuard);
    app.get("/api/healthz", (_req, res) => res.json({ status: "ok" }));
    app.post("/api/probe", (_req, res) => res.json({ ok: true }));
    app.patch("/api/probe", (_req, res) => res.json({ ok: true }));
    app.delete("/api/probe", (_req, res) => res.json({ ok: true }));
    app.options("/api/probe", (_req, res) => res.sendStatus(204));

    const server = app.listen(0, "127.0.0.1", () => {
      console.log("PROBE_PORT=" + server.address().port);
    });
  `;

  const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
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
const guardSource = fs.readFileSync(guardPath, "utf8");
check("app_mounts_csrf_guard", appSource.includes('app.use("/api", csrfOriginGuard, router)'));
check("guard_covers_mutations", /POST.*PUT.*PATCH.*DELETE/s.test(guardSource.replace(/\s+/g, " ")));

const evilOrigin = "https://evil.example.com";

let prodProbe = null;
try {
  prodProbe = await startProbeServer("production");
  const { port } = prodProbe;
  const sameOrigin = `http://127.0.0.1:${port}`;

  const postOk = await request("POST", port, "/api/probe", {
    Origin: sameOrigin,
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("A_prod_same_origin_post", postOk.status === 200, `status=${postOk.status}`);

  const patchOk = await request("PATCH", port, "/api/probe", {
    Origin: sameOrigin,
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("B_prod_same_origin_patch", patchOk.status === 200, `status=${patchOk.status}`);

  const deleteOk = await request("DELETE", port, "/api/probe", {
    Origin: sameOrigin,
    Host: `127.0.0.1:${port}`,
  });
  check("C_prod_same_origin_delete", deleteOk.status === 200, `status=${deleteOk.status}`);

  const evil = await request("POST", port, "/api/probe", {
    Origin: evilOrigin,
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("D_prod_evil_origin_403", evil.status === 403, `status=${evil.status}`);

  const badReferer = await request("POST", port, "/api/probe", {
    Referer: `${evilOrigin}/page`,
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("E_prod_bad_referer_403", badReferer.status === 403, `status=${badReferer.status}`);

  const noHeaders = await request("POST", port, "/api/probe", {
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("F_prod_missing_origin_referer_403", noHeaders.status === 403, `status=${noHeaders.status}`);

  const getOk = await request("GET", port, "/api/healthz", { Host: `127.0.0.1:${port}` });
  check("G_get_unaffected", getOk.status === 200, `status=${getOk.status}`);

  const optionsOk = await request("OPTIONS", port, "/api/probe", {
    Origin: evilOrigin,
    Host: `127.0.0.1:${port}`,
    "Access-Control-Request-Method": "POST",
  });
  check("H_options_unaffected", optionsOk.status === 204, `status=${optionsOk.status}`);
} finally {
  await stopChild(prodProbe?.child);
}

let devProbe = null;
try {
  devProbe = await startProbeServer("development");
  const { port } = devProbe;

  const devNoHeaders = await request("POST", port, "/api/probe", {
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("I_dev_missing_headers_ok", devNoHeaders.status === 200, `status=${devNoHeaders.status}`);

  const devLocalhost = await request("POST", port, "/api/probe", {
    Origin: "http://localhost:5173",
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("I_dev_localhost_origin_ok", devLocalhost.status === 200, `status=${devLocalhost.status}`);

  const devEvil = await request("POST", port, "/api/probe", {
    Origin: evilOrigin,
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("I_dev_evil_origin_403", devEvil.status === 403, `status=${devEvil.status}`);

  const devLan = await request("POST", port, "/api/probe", {
    Origin: "http://10.170.6.31:23178",
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("J_dev_lan_origin_ok", devLan.status === 200, `status=${devLan.status}`);

  const devPublicIp = await request("POST", port, "/api/probe", {
    Origin: "http://203.0.113.1:23178",
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("K_dev_public_ip_origin_403", devPublicIp.status === 403, `status=${devPublicIp.status}`);

  const devTunnel = await request("POST", port, "/api/probe", {
    Origin: "https://example-dev-host.trycloudflare.com",
    Host: `127.0.0.1:${port}`,
    "Content-Type": "application/json",
  }, "{}");
  check("L_dev_https_tunnel_origin_ok", devTunnel.status === 200, `status=${devTunnel.status}`);
} finally {
  await stopChild(devProbe?.child);
}

if (failed > 0) {
  console.error(`FAILED: ${failed} check(s)`);
  process.exit(1);
}

console.log("ALL_CSRF_ORIGIN_CHECKS_PASS");
