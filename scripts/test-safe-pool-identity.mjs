/**
 * Focused tests for redacted DB pool identity helper (no network / no SQL).
 * Run: node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-safe-pool-identity.mjs
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const modPath = pathToFileURL(
  path.join(root, "lib", "db", "src", "safePoolIdentity.ts"),
).href;

const {
  buildSafePoolIdentityFromConnectionString,
  matchSafePoolIdentity,
  summarizeSsl,
  toRedactedIdentityLogFields,
  FORBIDDEN_IDENTITY_LOG_KEYS,
} = await import(modPath);

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const SECRET = "unit-test-only-password-do-not-use";
const CERT_MATERIAL = "-----BEGIN CERT-----\nUNITTEST\n-----END CERT-----";

function withClearedPgEnv(fn) {
  const saved = {};
  for (const k of Object.keys(process.env)) {
    if (/^PG/i.test(k)) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  }
  try {
    return fn();
  } finally {
    for (const k of Object.keys(saved)) process.env[k] = saved[k];
  }
}

// --- summarizeSsl ---
{
  check("ssl_false_disabled", summarizeSsl(false).mode === "disabled" && !summarizeSsl(false).enabled);
  check("ssl_true_enabled", summarizeSsl(true).mode === "enabled" && summarizeSsl(true).enabled);
  const obj = summarizeSsl({
    rejectUnauthorized: false,
    cert: CERT_MATERIAL,
    key: "secret-key-material",
    ca: CERT_MATERIAL,
  });
  check("ssl_object_flags_only", obj.mode === "object" && obj.enabled && obj.hasCert && obj.hasKey && obj.hasCa);
  check("ssl_object_rejectUnauthorized", obj.rejectUnauthorized === false);
  const serialized = JSON.stringify(obj);
  check("ssl_summary_omits_cert_material", !serialized.includes(CERT_MATERIAL) && !serialized.includes("secret-key"));
}

// --- connection string parsing (Client, no connect) ---
withClearedPgEnv(() => {
  const url =
    `postgresql://postgres.zeocbumwgwhlagbeqgsq:${encodeURIComponent(SECRET)}` +
    `@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres`;
  const id = buildSafePoolIdentityFromConnectionString(url);
  check("parse_host", id.host === "aws-1-ap-northeast-1.pooler.supabase.com");
  check("parse_user", id.user === "postgres.zeocbumwgwhlagbeqgsq");
  check("parse_port", id.port === 5432);
  check("parse_database", id.database === "postgres");
  check("parse_password_present", id.passwordPresent === true);
  check("parse_ssl_default_disabled", id.ssl.enabled === false && id.ssl.mode === "disabled");
  check("parse_pgsslmode_env_null", id.pgSslModeEnv === null);
  check("parse_pgpassword_env_false", id.pgPasswordEnvPresent === false);

  const match = matchSafePoolIdentity(id, {
    host: "aws-1-ap-northeast-1.pooler.supabase.com",
    user: "postgres.zeocbumwgwhlagbeqgsq",
    port: 5432,
    database: "postgres",
    sslEnabled: false,
  });
  check(
    "match_all_expected",
    match.hostMatch && match.userMatch && match.portMatch && match.databaseMatch && match.sslMatch,
  );

  const logFields = toRedactedIdentityLogFields(id, match, {
    pid: 12345,
    startedAt: "2026-11-05T00:00:00.000Z",
  });
  const logJson = JSON.stringify(logFields);
  check("log_omits_secret_password", !logJson.includes(SECRET));
  check("log_omits_uri_scheme", !logJson.includes("postgresql://") && !logJson.includes("postgres://"));
  check("log_has_diag_marker", logFields.diag === "runtime_db_identity");
  check("log_has_pid", logFields.pid === 12345);

  for (const key of FORBIDDEN_IDENTITY_LOG_KEYS) {
    check(`log_forbids_key_${key}`, !Object.prototype.hasOwnProperty.call(logFields, key));
  }
});

// --- PGSSLMODE when URI has no ssl ---
withClearedPgEnv(() => {
  process.env.PGSSLMODE = "require";
  const url =
    `postgresql://postgres.zeocbumwgwhlagbeqgsq:${encodeURIComponent(SECRET)}` +
    `@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres`;
  const id = buildSafePoolIdentityFromConnectionString(url);
  check("pgsslmode_require_enables_ssl", id.ssl.enabled === true);
  check("pgsslmode_env_reported", id.pgSslModeEnv === "require");
  check("pgsslmode_secret_not_in_ssl_summary", !JSON.stringify(id.ssl).includes(SECRET));
});

// --- URI sslmode=disable wins over PGSSLMODE ---
withClearedPgEnv(() => {
  process.env.PGSSLMODE = "require";
  const url =
    `postgresql://postgres.zeocbumwgwhlagbeqgsq:${encodeURIComponent(SECRET)}` +
    `@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=disable`;
  const id = buildSafePoolIdentityFromConnectionString(url);
  check("uri_sslmode_disable_wins", id.ssl.enabled === false);
});

// --- mismatch detection ---
withClearedPgEnv(() => {
  const url = `postgresql://otheruser:${encodeURIComponent(SECRET)}@other.host:6543/otherdb`;
  const id = buildSafePoolIdentityFromConnectionString(url);
  const match = matchSafePoolIdentity(id, {
    host: "aws-1-ap-northeast-1.pooler.supabase.com",
    user: "postgres.zeocbumwgwhlagbeqgsq",
    port: 5432,
    database: "postgres",
    sslEnabled: false,
  });
  check(
    "mismatch_all_identity_fields",
    !match.hostMatch && !match.userMatch && !match.portMatch && !match.databaseMatch,
  );
});

// --- passwordPresent false when URI has empty password and no PGPASSWORD ---
withClearedPgEnv(() => {
  const url = "postgresql://postgres.zeocbumwgwhlagbeqgsq@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres";
  const id = buildSafePoolIdentityFromConnectionString(url);
  check("empty_uri_password_absent", id.passwordPresent === false);
  check("empty_uri_pgpassword_flag_false", id.pgPasswordEnvPresent === false);
});

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
