import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorkspaceEnv } from "./load-workspace-env.mjs";

const packageRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
loadWorkspaceEnv();

const port = Number(process.env.PORT ?? "23178");
if (!Number.isFinite(port) || port <= 0) {
  console.error(`Invalid PORT: ${process.env.PORT}`);
  process.exit(1);
}

process.env.PORT = String(port);
process.env.BASE_PATH = process.env.BASE_PATH ?? "/";
process.env.NODE_ENV = "development";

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

function listLanIpv4Addresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        out.push(entry.address);
      }
    }
  }
  return [...new Set(out)];
}

function verifyPortListening(targetPort, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const attempt = () => {
      const socket = net.connect({ host: "127.0.0.1", port: targetPort }, () => {
        socket.end();
        resolve();
      });
      socket.on("error", () => {
        socket.destroy();
        if (Date.now() - started >= timeoutMs) {
          reject(new Error(`127.0.0.1:${targetPort} is not accepting TCP connections`));
          return;
        }
        setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

const child = spawn(
  process.execPath,
  [viteBin, "dev", "--config", "vite.config.ts", "--host", "0.0.0.0", "--port", String(port), "--strictPort"],
  {
    cwd: packageRoot,
    stdio: ["inherit", "pipe", "inherit"],
    env: { ...process.env },
    windowsHide: false,
  },
);

let readyCheckStarted = false;

child.stdout?.on("data", (chunk) => {
  const text = chunk.toString();
  process.stdout.write(text);
  if (!readyCheckStarted && /ready in \d+/i.test(text)) {
    readyCheckStarted = true;
    verifyPortListening(port)
      .then(() => {
        const lanIps = listLanIpv4Addresses();
        console.log(`\nVerified local dev server: http://127.0.0.1:${port}/ (TCP OK)`);
        if (lanIps.length > 0) {
          console.log("Same Wi‑Fi / LAN — open on your phone (Chrome):");
          for (const ip of lanIps) {
            console.log(`  http://${ip}:${port}/`);
          }
          console.log(
            "Microphone / Web Speech: needs HTTPS or localhost (not LAN http://). " +
              `Run npm run dev:https-tunnel in another terminal for a verified HTTPS phone/tablet URL, ` +
              "or adb reverse tcp:" +
              `${port} tcp:${port} then open http://127.0.0.1:${port}/ on Android USB.`,
          );
        } else {
          console.log("No non-loopback IPv4 found — use ipconfig to find your Wi‑Fi IP for phone testing.");
        }
        console.log("");
      })
      .catch((err) => {
        console.error(`\n${err.message}. The Vite process may have failed to bind the port.\n`);
      });
  }
});

child.on("error", (err) => {
  console.error("Failed to launch Vite:", err);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.exit(1);
  }
  process.exit(code ?? 0);
});

process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
