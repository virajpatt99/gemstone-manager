/**
 * Static/wiring test: session store must use shared pool option (connect-pg-simple@10).
 * No network. Reads app.ts source + connect-pg-simple package API.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const appTs = fs.readFileSync(path.join(root, "artifacts", "api-server", "src", "app.ts"), "utf8");
check("app_imports_shared_pool", /import\s*\{\s*pool\s*\}\s*from\s*["']@workspace\/db["']/.test(appTs));
check("app_passes_pool_option", /new\s+PgStore\(\s*\{[\s\S]*?\bpool\s*,/.test(appTs) || /pool\s*,\s*\n\s*tableName/.test(appTs));
check("app_no_conString", !/\bconString\s*:/.test(appTs));

// Verify connect-pg-simple@10 documents/supports pool (from installed copy if present)
let cpsPath;
try {
  const req = createRequire(path.join(root, "artifacts", "api-server", "package.json"));
  cpsPath = req.resolve("connect-pg-simple/package.json");
} catch {
  // Fall back to sibling worktree install for API verification only
  const fallback = path.join(
    root,
    "..",
    "Gemstone-Manager-wt-runtime-db-identity-diag",
    "artifacts",
    "api-server",
    "node_modules",
    "connect-pg-simple",
    "package.json",
  );
  if (fs.existsSync(fallback)) cpsPath = fallback;
}

if (cpsPath) {
  const pkg = JSON.parse(fs.readFileSync(cpsPath, "utf8"));
  check("connect_pg_simple_version_10", pkg.version === "10.0.0");
  const indexJs = fs.readFileSync(path.join(path.dirname(cpsPath), "index.js"), "utf8");
  check("cps_supports_options_pool", /options\.pool\s*!==\s*undefined/.test(indexJs));
  check("cps_pool_does_not_own_when_passed", /this\.#ownsPg\s*=\s*false/.test(indexJs));
} else {
  check("connect_pg_simple_resolvable", false, "package not installed yet");
}

const dbIndex = fs.readFileSync(path.join(root, "lib", "db", "src", "index.ts"), "utf8");
check("db_exports_databasePoolConfig", /export\s+const\s+databasePoolConfig/.test(dbIndex));
check("db_pool_uses_databasePoolConfig", /new\s+Pool\(\s*databasePoolConfig\s*\)/.test(dbIndex));

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
