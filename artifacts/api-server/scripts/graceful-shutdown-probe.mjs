/**
 * Minimal shutdown probe for Windows (child.kill cannot deliver catchable SIGTERM).
 * Mirrors index.ts shutdown sequence: server.close -> pool.end -> exit 0.
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../lib/db/package.json"));
const pg = require("pg");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const app = express();
app.get("/api/healthz", (_req, res) => res.status(200).json({ ok: true }));

let shuttingDown = false;
const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = app.listen(Number(process.env.PORT), () => {
  console.log("Server listening");
  if (process.send) process.send("ready");
});

async function gracefulShutdown(_signal) {
  if (shuttingDown) {
    console.log("Shutdown already in progress");
    return;
  }
  shuttingDown = true;
  console.log("Graceful shutdown started");

  const forceExitTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out; forcing exit");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  try {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    console.log("HTTP server closed");
    await pool.end();
    console.log("Database pool closed");
    clearTimeout(forceExitTimer);
    console.log("Graceful shutdown complete");
    process.exit(0);
  } catch (err) {
    clearTimeout(forceExitTimer);
    console.error("Graceful shutdown failed", err);
    process.exit(1);
  }
}

process.on("SIGTERM", () => {
  void gracefulShutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void gracefulShutdown("SIGINT");
});
process.on("message", (msg) => {
  if (msg === "shutdown") {
    void gracefulShutdown("PROBE");
    void gracefulShutdown("PROBE_REPEAT");
  }
});
