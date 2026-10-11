/** @typedef {{ host: string; database: string }} LocalTarget */

const LOCAL_VERIFY =
  "postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

/**
 * When GEMSTONE_LOCAL_API=1, force the verify DB and never use repo .env Supabase URL.
 */
export function applyGemstoneLocalApiMode() {
  if (process.env.GEMSTONE_LOCAL_API !== "1") return;

  const base =
    process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim() || LOCAL_VERIFY;
  assertLocalVerifyTarget(base);
  process.env.DATABASE_URL = base;
}

export function assertLocalVerifyTarget(rawUrl) {
  if (/supabase|pooler\.supabase|aws-[0-9]+-/.test(rawUrl)) {
    throw new Error("Refusing Supabase or remote pooler URL for local API");
  }
  const u = new URL(rawUrl.replace(/^postgres:/, "postgresql:"));
  if (!LOCAL_HOSTS.has(u.hostname.toLowerCase())) {
    throw new Error(`Refusing non-local host: ${u.hostname}`);
  }
  const db = u.pathname.replace(/^\//, "") || "";
  if (db !== "gemstone_bizref_verify") {
    throw new Error(
      `Refusing database "${db}" (expected gemstone_bizref_verify on 127.0.0.1:5432)`,
    );
  }
}

/**
 * Embed PGPASSWORD into DATABASE_URL so connect-pg-simple and @workspace/db share one string.
 */
export function resolveDatabaseEnv() {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) {
    throw new Error("DATABASE_URL is required");
  }

  if (process.env.GEMSTONE_LOCAL_API === "1") {
    assertLocalVerifyTarget(raw);
  }

  const u = new URL(raw.replace(/^postgres:/, "postgresql:"));
  if (!u.password) {
    const pg = process.env.PGPASSWORD;
    if (typeof pg !== "string" || pg.length === 0) {
      throw new Error(
        "Local PostgreSQL: set PGPASSWORD (secure prompt) or embed the password in DATABASE_URL. " +
          "SCRAM auth fails when the client password is undefined.",
      );
    }
    u.password = pg;
  }

  process.env.DATABASE_URL = u.toString();
}

/** @returns {LocalTarget} */
export function localDatabaseTargetSummary() {
  try {
    const u = new URL(
      process.env.DATABASE_URL.replace(/^postgres:/, "postgresql:"),
    );
    return {
      host: u.hostname,
      database: u.pathname.replace(/^\//, "") || "(default)",
    };
  } catch {
    return { host: "?", database: "?" };
  }
}
