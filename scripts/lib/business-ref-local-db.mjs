/**
 * Local-only business-reference test DB guardrails.
 * Never falls back to DATABASE_URL when requireIsolated is true.
 */

export const LOCAL_BIZREF_DB_NAME = "gemstone_bizref_verify";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

/**
 * True for PostgreSQL inet_server_addr() / host strings that are loopback only.
 * Accepts bare addresses and host-prefix CIDR forms such as 127.0.0.1/32.
 * Null/empty (e.g. some local socket reports) is treated as not a remote address.
 */
export function isLocalLoopbackServerAddr(addr) {
  if (addr == null) return true;
  const raw = String(addr).trim().toLowerCase();
  if (!raw) return true;
  const host = raw.includes("/") ? raw.slice(0, raw.indexOf("/")) : raw;
  return host === "127.0.0.1" || host === "::1" || host === "localhost";
}

export function parseRequireIsolatedClone(argv = process.argv) {
  if (process.env.BUSINESS_REF_REQUIRE_ISOLATED_CLONE === "1") return true;
  return argv.includes("--require-isolated-clone");
}

export function assertLocalBizrefDatabaseUrl(rawUrl) {
  if (!rawUrl?.trim()) {
    throw new Error("BUSINESS_REF_DRY_RUN_DATABASE_URL is required");
  }
  if (/supabase|pooler\.supabase|aws-[0-9]+-/.test(rawUrl)) {
    throw new Error("Refusing Supabase or remote pooler URL");
  }
  const u = new URL(rawUrl.replace(/^postgres:/, "postgresql:"));
  if (!LOCAL_HOSTS.has(u.hostname.toLowerCase())) {
    throw new Error(`Refusing non-local host: ${u.hostname}`);
  }
  const db = u.pathname.replace(/^\//, "") || "";
  if (db !== LOCAL_BIZREF_DB_NAME) {
    throw new Error(`Refusing database "${db}" (expected ${LOCAL_BIZREF_DB_NAME})`);
  }
}

/**
 * @param {{ requireIsolated?: boolean }} [options]
 */
export function resolveBusinessRefLocalUrl(options = {}) {
  const requireIsolated = options.requireIsolated ?? parseRequireIsolatedClone();
  const cloneUrl = process.env.BUSINESS_REF_DRY_RUN_DATABASE_URL?.trim() || "";

  if (cloneUrl) {
    assertLocalBizrefDatabaseUrl(cloneUrl);
    return { url: cloneUrl, connectionSource: "BUSINESS_REF_DRY_RUN_DATABASE_URL" };
  }

  if (requireIsolated) {
    throw new Error(
      "Set BUSINESS_REF_DRY_RUN_DATABASE_URL to postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify (session only). DATABASE_URL is not used.",
    );
  }

  throw new Error("BUSINESS_REF_DRY_RUN_DATABASE_URL is not set");
}

/** Apply PGPASSWORD to URL when the URI has no embedded password. */
export function connectionStringForLocalPool(baseUrl) {
  const u = new URL(baseUrl.replace(/^postgres:/, "postgresql:"));
  if (!u.password && process.env.PGPASSWORD) {
    u.password = process.env.PGPASSWORD;
  }
  if (!u.password && !process.env.PGPASSWORD) {
    throw new Error("PGPASSWORD is required for local integration tests (set in shell; never commit).");
  }
  return u.toString();
}

export function safeDatabaseTargetSummary(dbUrl) {
  try {
    const u = new URL(dbUrl.replace(/^postgres:/, "postgresql:"));
    return {
      host: u.hostname,
      port: u.port || "5432",
      database: u.pathname?.replace(/^\//, "") || "(default)",
    };
  } catch {
    return { parseError: true };
  }
}
