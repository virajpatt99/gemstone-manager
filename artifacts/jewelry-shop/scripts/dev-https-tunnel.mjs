/**
 * HTTPS dev access for phones/tablets (secure context for Web Speech + mic).
 *
 * Requires cloudflared on PATH, or set CLOUDFLARED to the executable path.
 * Forwards to the running Vite dev server (default port 23178).
 *
 * Security: quick tunnels get a public URL — use only with non-production data,
 * stop the tunnel when finished, and do not share the URL widely.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT ?? "23178");
const target = `http://127.0.0.1:${port}`;

function resolveCloudflared() {
  const fromEnv = process.env.CLOUDFLARED?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  const winTemp = path.join(os.tmpdir(), "cloudflared.exe");
  if (process.platform === "win32" && fs.existsSync(winTemp)) return winTemp;

  return "cloudflared";
}

function verifyLocalPort(targetPort) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: "127.0.0.1", port: targetPort }, () => {
      socket.end();
      resolve();
    });
    socket.on("error", () => {
      socket.destroy();
      reject(
        new Error(
          `Nothing is listening on 127.0.0.1:${targetPort}. Start the shop dev server first (npm run dev in jewelry-shop).`,
        ),
      );
    });
  });
}

function extractTunnelUrl(text) {
  const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  return match ? match[0] : null;
}

async function verifyHttps(url) {
  const res = await fetch(`${url}/`, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`Tunnel URL returned HTTP ${res.status} for ${url}/`);
  }
  const api = await fetch(`${url}/api/healthz`, { redirect: "follow" });
  if (!api.ok) {
    throw new Error(`Tunnel /api/healthz returned HTTP ${api.status} (is API running on :8080?)`);
  }
}

await verifyLocalPort(port);

const bin = resolveCloudflared();
console.log(`Starting Cloudflare quick tunnel → ${target}`);
console.log("Keep this terminal open. Stop with Ctrl+C.\n");

const child = spawn(
  bin,
  ["tunnel", "--url", target, "--no-autoupdate"],
  { stdio: ["inherit", "pipe", "pipe"], windowsHide: false },
);

let printed = false;
let buffer = "";

const onChunk = (chunk) => {
  const text = chunk.toString();
  process.stderr.write(text);
  buffer += text;
  if (printed) return;
  const url = extractTunnelUrl(buffer);
  if (!url) return;
  printed = true;
  verifyHttps(url)
    .then(() => {
      console.log("\n--- Verified HTTPS dev URL (secure context for mic/speech) ---");
      console.log(url);
      console.log("Open this URL on phone/tablet Chrome or Edge over HTTPS.");
      console.log(
        "Warning: this URL is reachable on the public internet while the tunnel runs. " +
          "Use dev/test data only; stop the tunnel when done.",
      );
      console.log("Ensure API server is on 127.0.0.1:8080 (Vite proxies /api).\n");
    })
    .catch((err) => {
      console.error(`\nTunnel URL found but verification failed: ${err.message}\n`);
    });
};

child.stdout.on("data", onChunk);
child.stderr.on("data", onChunk);

child.on("error", (err) => {
  if (err.code === "ENOENT") {
    console.error(
      "cloudflared not found. Install from https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/downloads/ " +
        "or set CLOUDFLARED to the executable path.",
    );
  } else {
    console.error("Failed to start cloudflared:", err.message);
  }
  process.exit(1);
});

child.on("exit", (code) => process.exit(code ?? 0));

process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
