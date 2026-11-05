import pg from "pg";

const { Client } = pg;

/** Non-secret connection identity derived the same way Pool/Client resolve config. */
export type SafeSslSummary = {
  enabled: boolean;
  mode: "disabled" | "enabled" | "object";
  rejectUnauthorized: boolean | null;
  hasCert: boolean;
  hasKey: boolean;
  hasCa: boolean;
};

export type SafePoolIdentity = {
  host: string;
  user: string;
  port: number;
  database: string;
  passwordPresent: boolean;
  pgPasswordEnvPresent: boolean;
  pgSslModeEnv: string | null;
  ssl: SafeSslSummary;
};

export type ExpectedPoolIdentity = {
  host: string;
  user: string;
  port: number;
  database: string;
  /** When set, compared to summarized SSL enabled flag. */
  sslEnabled: boolean;
};

export type SafePoolIdentityMatch = {
  hostMatch: boolean;
  userMatch: boolean;
  portMatch: boolean;
  databaseMatch: boolean;
  sslMatch: boolean;
};

/**
 * Summarize pg SSL config without exposing certificate or key material.
 */
export function summarizeSsl(ssl: unknown): SafeSslSummary {
  if (ssl === false || ssl === undefined || ssl === null) {
    return {
      enabled: false,
      mode: "disabled",
      rejectUnauthorized: null,
      hasCert: false,
      hasKey: false,
      hasCa: false,
    };
  }
  if (ssl === true) {
    return {
      enabled: true,
      mode: "enabled",
      rejectUnauthorized: null,
      hasCert: false,
      hasKey: false,
      hasCa: false,
    };
  }
  if (typeof ssl === "object") {
    const obj = ssl as Record<string, unknown>;
    return {
      enabled: true,
      mode: "object",
      rejectUnauthorized:
        typeof obj.rejectUnauthorized === "boolean"
          ? obj.rejectUnauthorized
          : null,
      hasCert: obj.cert != null && String(obj.cert).length > 0,
      hasKey: obj.key != null && String(obj.key).length > 0,
      hasCa: obj.ca != null && String(obj.ca).length > 0,
    };
  }
  return {
    enabled: Boolean(ssl),
    mode: "enabled",
    rejectUnauthorized: null,
    hasCert: false,
    hasKey: false,
    hasCa: false,
  };
}

/**
 * Build a redacted identity from the exact connection string captured by the
 * first @workspace/db pool. Uses public `pg.Client` construction only — never
 * connects or runs SQL.
 */
/** Runtime shape present on pg.Client but omitted from @types/pg. */
type ClientWithParams = InstanceType<typeof Client> & {
  connectionParameters: { ssl?: unknown };
};

export function buildSafePoolIdentityFromConnectionString(
  connectionString: string,
): SafePoolIdentity {
  const client = new Client({ connectionString }) as ClientWithParams;
  const ssl = summarizeSsl(client.connectionParameters.ssl);
  const pgSslModeRaw = process.env.PGSSLMODE;
  const identity: SafePoolIdentity = {
    host: client.host ?? "",
    user: client.user ?? "",
    port: client.port,
    database: client.database ?? "",
    passwordPresent: Boolean(client.password),
    pgPasswordEnvPresent: Boolean(process.env.PGPASSWORD),
    pgSslModeEnv:
      typeof pgSslModeRaw === "string" && pgSslModeRaw.length > 0
        ? pgSslModeRaw
        : null,
    ssl,
  };
  return identity;
}

export function matchSafePoolIdentity(
  actual: SafePoolIdentity,
  expected: ExpectedPoolIdentity,
): SafePoolIdentityMatch {
  return {
    hostMatch: actual.host === expected.host,
    userMatch: actual.user === expected.user,
    portMatch: actual.port === expected.port,
    databaseMatch: actual.database === expected.database,
    sslMatch: actual.ssl.enabled === expected.sslEnabled,
  };
}

/** Keys that must never appear in a logged diagnostic payload. */
export const FORBIDDEN_IDENTITY_LOG_KEYS = [
  "password",
  "connectionString",
  "DATABASE_URL",
  "cert",
  "key",
  "ca",
  "fingerprint",
  "hash",
] as const;

/**
 * Build the exact object shape intended for logger.info — scalars only.
 * Never includes URI, password, or certificate material.
 */
export function toRedactedIdentityLogFields(
  identity: SafePoolIdentity,
  match: SafePoolIdentityMatch,
  meta: { pid: number; startedAt: string },
): Record<string, unknown> {
  return {
    diag: "runtime_db_identity",
    pid: meta.pid,
    startedAt: meta.startedAt,
    host: identity.host,
    user: identity.user,
    port: identity.port,
    database: identity.database,
    passwordPresent: identity.passwordPresent,
    pgPasswordEnvPresent: identity.pgPasswordEnvPresent,
    pgSslModeEnv: identity.pgSslModeEnv,
    sslEnabled: identity.ssl.enabled,
    sslMode: identity.ssl.mode,
    sslRejectUnauthorized: identity.ssl.rejectUnauthorized,
    sslHasCert: identity.ssl.hasCert,
    sslHasKey: identity.ssl.hasKey,
    sslHasCa: identity.ssl.hasCa,
    hostMatch: match.hostMatch,
    userMatch: match.userMatch,
    portMatch: match.portMatch,
    databaseMatch: match.databaseMatch,
    sslMatch: match.sslMatch,
  };
}
