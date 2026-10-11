/**
 * Resolve read-only dry-run DB target. Never logs connection strings.
 */
import fs from "node:fs";
import path from "node:path";

export function loadWorkspaceEnv(root) {
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i === -1) continue;
    const key = line.slice(0, i).trim();
    if (process.env[key]) continue;
    let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

export function parseRequireIsolatedClone(argv = process.argv) {
  if (process.env.BUSINESS_REF_REQUIRE_ISOLATED_CLONE === "1") return true;
  return argv.includes("--require-isolated-clone");
}

/**
 * @returns {{
 *   url: string | null,
 *   cloneUsed: boolean,
 *   connectionSource: string,
 *   requireIsolatedClone: boolean,
 *   isolatedCloneConfigured: boolean,
 * }}
 */
export function resolveDryRunDatabaseTarget(options = {}) {
  const requireIsolatedClone = options.requireIsolatedClone ?? parseRequireIsolatedClone();
  const businessRef = process.env.BUSINESS_REF_DRY_RUN_DATABASE_URL?.trim() || "";
  const clone = process.env.DATABASE_CLONE_URL?.trim() || "";
  const primary = process.env.DATABASE_URL?.trim() || "";
  const isolatedCloneConfigured = Boolean(businessRef || clone);

  if (businessRef) {
    return {
      url: businessRef,
      cloneUsed: true,
      connectionSource: "BUSINESS_REF_DRY_RUN_DATABASE_URL",
      requireIsolatedClone,
      isolatedCloneConfigured: true,
    };
  }
  if (clone) {
    return {
      url: clone,
      cloneUsed: true,
      connectionSource: "DATABASE_CLONE_URL",
      requireIsolatedClone,
      isolatedCloneConfigured: true,
    };
  }

  if (requireIsolatedClone) {
    return {
      url: null,
      cloneUsed: false,
      connectionSource: "none",
      requireIsolatedClone: true,
      isolatedCloneConfigured: false,
    };
  }

  if (primary) {
    return {
      url: primary,
      cloneUsed: false,
      connectionSource: "DATABASE_URL",
      requireIsolatedClone,
      isolatedCloneConfigured: false,
    };
  }

  return {
    url: null,
    cloneUsed: false,
    connectionSource: "none",
    requireIsolatedClone,
    isolatedCloneConfigured: false,
  };
}

/** Host/database metadata only — no credentials. */
export function safeDatabaseTargetSummary(dbUrl) {
  if (!dbUrl) return { configured: false };
  try {
    const u = new URL(dbUrl.replace(/^postgres:/, "postgresql:"));
    return {
      configured: true,
      host: u.hostname,
      port: u.port || "5432",
      database: u.pathname?.replace(/^\//, "") || "(default)",
    };
  } catch {
    return { configured: true, parseError: true };
  }
}
