import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";
import { resolveDatabaseConnectionString } from "./resolveDatabaseUrl";
import {
  buildDatabasePoolConfig,
  type DatabasePoolConfig,
} from "./databaseSsl";
import {
  buildSafePoolIdentityFromConnectionString,
  summarizeSsl,
} from "./safePoolIdentity";
import type { SafePoolIdentity } from "./safePoolIdentity";

const { Pool } = pg;

if (!process.env.DATABASE_URL?.trim()) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

const connectionString = resolveDatabaseConnectionString(process.env.DATABASE_URL);
if (connectionString !== process.env.DATABASE_URL.trim()) {
  process.env.DATABASE_URL = connectionString;
}

/** Shared pool config (connection string + optional CA TLS). Used by Drizzle and session store. */
export const databasePoolConfig: DatabasePoolConfig =
  buildDatabasePoolConfig(connectionString);

export const pool = new Pool(databasePoolConfig);
export const db = drizzle(pool, { schema });

/**
 * Redacted identity for the shared @workspace/db pool (also used by session store).
 * Reflects effective SSL after DATABASE_SSL_CA / URI stripping. Does not connect.
 */
export function getSafePoolIdentity(): SafePoolIdentity {
  const base = buildSafePoolIdentityFromConnectionString(
    databasePoolConfig.connectionString,
  );
  if (databasePoolConfig.ssl) {
    return {
      ...base,
      ssl: summarizeSsl(databasePoolConfig.ssl),
    };
  }
  return base;
}

export {
  buildDatabasePoolConfig,
  parseDatabaseSslCa,
  stripSslQueryParamsFromConnectionString,
  listSslQueryParamNames,
  summarizeDatabaseSslForLog,
  DatabaseSslConfigError,
} from "./databaseSsl";
export type { DatabasePoolConfig, DatabaseSslConfig } from "./databaseSsl";

export {
  buildSafePoolIdentityFromConnectionString,
  matchSafePoolIdentity,
  summarizeSsl,
  toRedactedIdentityLogFields,
  FORBIDDEN_IDENTITY_LOG_KEYS,
} from "./safePoolIdentity";
export type {
  ExpectedPoolIdentity,
  SafePoolIdentity,
  SafePoolIdentityMatch,
  SafeSslSummary,
} from "./safePoolIdentity";

export * from "./schema";
