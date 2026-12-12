import type { Server } from "node:http";
import app, { sessionStore } from "./app";
import {
  getSafePoolIdentity,
  matchSafePoolIdentity,
  pool,
  toRedactedIdentityLogFields,
} from "@workspace/db";
import { logger } from "./lib/logger";
import { initializeSchema } from "./lib/startupSchema";

/** Render allows ~30s after SIGTERM before SIGKILL. */
const SHUTDOWN_TIMEOUT_MS = 30_000;

/** Expected Session Pooler identity for optional RUNTIME_DB_IDENTITY_DIAG (non-secret). */
const EXPECTED_POOL_IDENTITY = {
  host: "aws-1-ap-northeast-1.pooler.supabase.com",
  user: "postgres.zeocbumwgwhlagbeqgsq",
  port: 5432,
  database: "postgres",
  // When DATABASE_SSL_CA is set, shared pool enables verified TLS.
  sslEnabled: Boolean(process.env.DATABASE_SSL_CA?.trim()),
} as const;

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

if (process.env.RUNTIME_DB_IDENTITY_DIAG === "1") {
  const identity = getSafePoolIdentity();
  const match = matchSafePoolIdentity(identity, EXPECTED_POOL_IDENTITY);
  logger.info(
    toRedactedIdentityLogFields(identity, match, {
      pid: process.pid,
      startedAt: new Date().toISOString(),
    }),
    "Runtime DB identity (redacted)",
  );
}

// pg removes failed idle connections. Handle the error event so the API can reconnect.
pool.on("error", (err) => {
  logger.warn({ err }, "Idle database connection lost");
});

try {
  await initializeSchema();
} catch (err) {
  logger.error({ err }, "Startup aborted: schema initialization failed");
  process.exit(1);
}

let shuttingDown = false;

async function closeDatabasePool(): Promise<void> {
  await pool.end();
  logger.info("Database pool closed");
}

async function closeSessionStore(): Promise<void> {
  // Session store is constructed with the shared @workspace/db `pool` option
  // (connect-pg-simple@10). close() stops prune timers; it does not end the
  // shared pool (ownsPg=false). pool.end() in closeDatabasePool owns lifecycle.
  await sessionStore.close();
  logger.info("Session store closed");
}

async function gracefulShutdown(signal: string, server: Server): Promise<void> {
  if (shuttingDown) {
    logger.warn({ signal }, "Shutdown already in progress");
    return;
  }
  shuttingDown = true;

  logger.info({ signal }, "Graceful shutdown started");

  const forceExitTimer = setTimeout(() => {
    logger.error({ timeoutMs: SHUTDOWN_TIMEOUT_MS }, "Graceful shutdown timed out; forcing exit");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  try {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        logger.info("HTTP server closed");
        resolve();
      });
    });

    await closeSessionStore();
    await closeDatabasePool();

    clearTimeout(forceExitTimer);
    logger.info("Graceful shutdown complete");
    process.exit(0);
  } catch (err) {
    clearTimeout(forceExitTimer);
    logger.error({ err, signal }, "Graceful shutdown failed");
    process.exit(1);
  }
}

function registerShutdownHandlers(server: Server): void {
  const onSignal = (signal: string) => {
    void gracefulShutdown(signal, server);
  };

  process.on("SIGTERM", () => onSignal("SIGTERM"));
  process.on("SIGINT", () => onSignal("SIGINT"));
}

const server = app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

registerShutdownHandlers(server);
