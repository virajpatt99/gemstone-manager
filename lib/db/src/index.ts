import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";
import { resolveDatabaseConnectionString } from "./resolveDatabaseUrl";
import { buildSafePoolIdentityFromConnectionString } from "./safePoolIdentity";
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

export const pool = new Pool({ connectionString });
export const db = drizzle(pool, { schema });

/**
 * Redacted identity for the first @workspace/db pool only (not the session store).
 * Uses the exact connectionString captured at pool construction. Does not connect.
 */
export function getSafePoolIdentity(): SafePoolIdentity {
  return buildSafePoolIdentityFromConnectionString(connectionString);
}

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
