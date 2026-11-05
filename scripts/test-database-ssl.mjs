/**
 * Unit tests for shared DATABASE_SSL_CA / pool TLS helpers (no network).
 * Run from repo root (with deps): 
 *   node --experimental-strip-types scripts/test-database-ssl.mjs
 */
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import fs from "node:fs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const modPath = pathToFileURL(path.join(root, "lib", "db", "src", "databaseSsl.ts")).href;

const {
  parseDatabaseSslCa,
  stripSslQueryParamsFromConnectionString,
  listSslQueryParamNames,
  buildDatabasePoolConfig,
  summarizeDatabaseSslForLog,
  DatabaseSslConfigError,
} = await import(modPath);

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const SECRET = "unit-test-only-password-do-not-use";
const CA_PEM = `-----BEGIN CERTIFICATE-----
MIIBunitTestOnlyNotARealCertificateDataXXXX
-----END CERTIFICATE-----`;

const baseUrl =
  `postgresql://postgres.zeocbumwgwhlagbeqgsq:${encodeURIComponent(SECRET)}` +
  `@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres`;

// --- missing / empty CA preserves non-SSL config ---
{
  check("missing_ca_undefined", parseDatabaseSslCa(undefined) === undefined);
  check("missing_ca_null", parseDatabaseSslCa(null) === undefined);
  check("missing_ca_empty", parseDatabaseSslCa("   ") === undefined);
  const cfg = buildDatabasePoolConfig(baseUrl, undefined);
  check("absent_ca_no_ssl_key", cfg.ssl === undefined);
  check("absent_ca_keeps_connection_string", cfg.connectionString === baseUrl);
}

// --- valid CA enables rejectUnauthorized ---
{
  const ssl = parseDatabaseSslCa(CA_PEM);
  check("valid_ca_reject_unauthorized_true", ssl?.rejectUnauthorized === true);
  check("valid_ca_has_pem", ssl?.ca.includes("BEGIN CERTIFICATE") === true);
  const cfg = buildDatabasePoolConfig(baseUrl, CA_PEM);
  check("pool_ssl_reject_true", cfg.ssl?.rejectUnauthorized === true);
  check("pool_ssl_ca_present", Boolean(cfg.ssl?.ca));
}

// --- invalid CA ---
{
  let threw = false;
  try {
    parseDatabaseSslCa("not-a-pem");
  } catch (e) {
    threw = e instanceof DatabaseSslConfigError;
    check("invalid_ca_throws_typed", threw);
    check(
      "invalid_ca_error_safe_message",
      threw &&
        String(e.message).includes("DATABASE_SSL_CA") &&
        !String(e.message).includes("not-a-pem"),
    );
  }
  check("invalid_ca_did_throw", threw);

  let threwKey = false;
  try {
    parseDatabaseSslCa("-----BEGIN RSA PRIVATE KEY-----\nxx\n-----END RSA PRIVATE KEY-----");
  } catch (e) {
    threwKey = e instanceof DatabaseSslConfigError;
    check("private_key_rejected_no_key_body", !String(e.message).includes("xx"));
  }
  check("private_key_rejected", threwKey);
}

// --- URI sslmode stripped when CA present ---
{
  const withSslmode = baseUrl + "?sslmode=require";
  check(
    "detects_sslmode",
    listSslQueryParamNames(withSslmode).includes("sslmode"),
  );
  const stripped = stripSslQueryParamsFromConnectionString(withSslmode);
  check("strips_sslmode", !listSslQueryParamNames(stripped.connectionString).includes("sslmode"));
  check("strip_reports_removed", stripped.removedKeys.includes("sslmode"));
  check("strip_preserves_password_encoding", stripped.connectionString.includes(encodeURIComponent(SECRET)));

  const cfg = buildDatabasePoolConfig(withSslmode, CA_PEM);
  check(
    "ca_mode_strips_sslmode_from_pool_url",
    !listSslQueryParamNames(cfg.connectionString).includes("sslmode"),
  );
  check("ca_mode_keeps_explicit_ssl", cfg.ssl?.rejectUnauthorized === true);

  // Prove pg would otherwise overwrite: connectionString-only with sslmode vs explicit ssl
  const requireFromDb = createRequire(path.join(root, "lib", "db", "package.json"));
  const { Client } = requireFromDb("pg");
  const overwritten = new Client({
    connectionString: withSslmode,
    ssl: { ca: CA_PEM, rejectUnauthorized: true },
  });
  // After pg parse, ssl from URI sslmode=require becomes {} (no ca) — documents why we strip
  const parsedSsl = overwritten.connectionParameters.ssl;
  const uriWipedCa =
    parsedSsl &&
    typeof parsedSsl === "object" &&
    !parsedSsl.ca;
  check("pg_uri_sslmode_overwrites_explicit_ca_without_strip", uriWipedCa === true);

  const safe = new Client(buildDatabasePoolConfig(withSslmode, CA_PEM));
  check(
    "stripped_config_keeps_ca_on_client",
    safe.connectionParameters.ssl &&
      safe.connectionParameters.ssl.ca === CA_PEM.trim() &&
      safe.connectionParameters.ssl.rejectUnauthorized === true,
  );
}

// --- log summary never includes PEM or password ---
{
  const cfg = buildDatabasePoolConfig(baseUrl, CA_PEM);
  const summary = summarizeDatabaseSslForLog(cfg);
  const json = JSON.stringify(summary);
  check("log_omits_pem", !json.includes("BEGIN CERTIFICATE") && !json.includes(CA_PEM));
  check("log_omits_password", !json.includes(SECRET));
  check("log_flags_ssl", summary.sslConfigured === true && summary.rejectUnauthorized === true);
}

// --- both-pool equivalence: shared config object shape ---
{
  const cfg = buildDatabasePoolConfig(baseUrl + "?sslmode=verify-full&sslrootcert=/tmp/x.crt", CA_PEM);
  check("shared_config_has_ssl_and_string", Boolean(cfg.connectionString) && Boolean(cfg.ssl));
  check(
    "shared_config_stripped_sslrootcert",
    !listSslQueryParamNames(cfg.connectionString).includes("sslrootcert"),
  );
}

// --- offline real CA file (no network) ---
{
  const caPath = "C:\\Suvarna-Production-Backups\\supabase-root-ca.crt";
  if (fs.existsSync(caPath)) {
    const pem = fs.readFileSync(caPath, "utf8");
    const ssl = parseDatabaseSslCa(pem);
    check("real_ca_file_parses", ssl?.rejectUnauthorized === true && Boolean(ssl?.ca));
    const cfg = buildDatabasePoolConfig(baseUrl, pem);
    const client = (() => {
      const requireFromDb = createRequire(path.join(root, "lib", "db", "package.json"));
      const { Client } = requireFromDb("pg");
      return new Client(cfg);
    })();
    check(
      "real_ca_client_tls_verify_enabled",
      client.connectionParameters.ssl?.rejectUnauthorized === true &&
        Boolean(client.connectionParameters.ssl?.ca),
    );
    console.log(
      "NOTE: Live SELECT 1 against production Session Pooler skipped (safety: no production DB connections in this task).",
    );
  } else {
    console.log("NOTE: supabase-root-ca.crt not found locally; skipped real-CA offline checks.");
  }
}

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
