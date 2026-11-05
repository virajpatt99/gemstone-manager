/**
 * Shared Supabase / Postgres TLS configuration for @workspace/db and session store.
 *
 * When DATABASE_SSL_CA is set to a PEM certificate, callers must use the returned
 * `ssl` object with rejectUnauthorized: true. URI sslmode / sslrootcert / etc. are
 * stripped from the connection string so pg-connection-string cannot overwrite
 * the explicit CA settings (pg Object.assign parse(connectionString) over config).
 *
 * When DATABASE_SSL_CA is absent, returns ssl: undefined so pg keeps its existing
 * default / URI / PGSSLMODE behavior (fail-open for backward compatibility with
 * the currently restored production deploy that has no CA env yet).
 */

export type DatabaseSslConfig = {
  ca: string;
  rejectUnauthorized: true;
};

export type DatabasePoolConfig = {
  connectionString: string;
  ssl?: DatabaseSslConfig;
};

/** Query keys that would create/replace config.ssl when parsed by pg-connection-string. */
const SSL_QUERY_KEYS = new Set([
  "ssl",
  "sslmode",
  "sslrootcert",
  "sslcert",
  "sslkey",
  "sslpassword",
  "uselibpqcompat",
]);

export class DatabaseSslConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseSslConfigError";
  }
}

/**
 * Validate DATABASE_SSL_CA PEM text. Never include the PEM in the error message.
 */
export function parseDatabaseSslCa(
  raw: string | undefined | null,
): DatabaseSslConfig | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }

  if (!/-----BEGIN CERTIFICATE-----/.test(trimmed)) {
    throw new DatabaseSslConfigError(
      "DATABASE_SSL_CA is set but does not contain a PEM BEGIN CERTIFICATE header",
    );
  }
  if (!/-----END CERTIFICATE-----/.test(trimmed)) {
    throw new DatabaseSslConfigError(
      "DATABASE_SSL_CA is set but does not contain a PEM END CERTIFICATE footer",
    );
  }
  // Reject obvious private-key material if pasted by mistake
  if (/BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/.test(trimmed)) {
    throw new DatabaseSslConfigError(
      "DATABASE_SSL_CA must be a certificate PEM, not a private key",
    );
  }

  return {
    ca: trimmed,
    rejectUnauthorized: true,
  };
}

/**
 * Remove SSL-related query parameters from a Postgres URL without logging secrets.
 * If the URL cannot be parsed, returns the original string unchanged.
 */
export function stripSslQueryParamsFromConnectionString(rawUrl: string): {
  connectionString: string;
  removedKeys: string[];
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { connectionString: trimmed, removedKeys: [] };
  }

  let u: URL;
  try {
    u = new URL(trimmed.replace(/^postgres:/i, "postgresql:"));
  } catch {
    return { connectionString: trimmed, removedKeys: [] };
  }

  const removedKeys: string[] = [];
  for (const key of [...u.searchParams.keys()]) {
    if (SSL_QUERY_KEYS.has(key.toLowerCase())) {
      u.searchParams.delete(key);
      removedKeys.push(key.toLowerCase());
    }
  }

  // Prefer preserving original scheme prefix (postgres vs postgresql) when possible.
  let out = u.toString();
  if (/^postgres:/i.test(trimmed) && !/^postgres:/i.test(out)) {
    out = out.replace(/^postgresql:/i, "postgres:");
  }

  return { connectionString: out, removedKeys: [...new Set(removedKeys)] };
}

/**
 * Detect whether a connection string declares SSL query params (for tests / diagnostics).
 * Does not return secret values.
 */
export function listSslQueryParamNames(rawUrl: string): string[] {
  try {
    const u = new URL(rawUrl.trim().replace(/^postgres:/i, "postgresql:"));
    return [...u.searchParams.keys()]
      .map((k) => k.toLowerCase())
      .filter((k) => SSL_QUERY_KEYS.has(k));
  } catch {
    return [];
  }
}

/**
 * Build Pool/Client config: optional CA SSL + connection string with SSL query params stripped
 * when CA mode is active (so explicit ssl is not overwritten by pg parse).
 */
export function buildDatabasePoolConfig(
  connectionString: string,
  caEnv: string | undefined | null = process.env.DATABASE_SSL_CA,
): DatabasePoolConfig {
  const ssl = parseDatabaseSslCa(caEnv);

  if (!ssl) {
    return { connectionString };
  }

  const { connectionString: cleaned } =
    stripSslQueryParamsFromConnectionString(connectionString);

  return {
    connectionString: cleaned,
    ssl,
  };
}

/** Redacted summary safe for logs (no PEM / URI / password). */
export function summarizeDatabaseSslForLog(
  config: DatabasePoolConfig,
): Record<string, unknown> {
  return {
    sslConfigured: Boolean(config.ssl),
    rejectUnauthorized: config.ssl ? config.ssl.rejectUnauthorized : null,
    caPresent: Boolean(config.ssl?.ca && config.ssl.ca.length > 0),
    caLength: config.ssl?.ca ? config.ssl.ca.length : 0,
  };
}
