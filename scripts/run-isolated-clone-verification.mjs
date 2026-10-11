/**
 * Runs strict clone-only dry-run + validate. Requires clone URL env (never commits secrets).
 * Usage:
 *   set BUSINESS_REF_DRY_RUN_DATABASE_URL=...  (session only)
 *   node scripts/run-isolated-clone-verification.mjs
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorkspaceEnv, resolveDryRunDatabaseTarget } from "./lib/dry-run-db-target.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
loadWorkspaceEnv(root);

const target = resolveDryRunDatabaseTarget({ requireIsolatedClone: true });
if (!target.url) {
  console.log(
    JSON.stringify(
      {
        ok: false,
        step: "precheck",
        message:
          "Set BUSINESS_REF_DRY_RUN_DATABASE_URL or DATABASE_CLONE_URL, then re-run. No DATABASE_URL fallback.",
        isolatedCloneConfigured: target.isolatedCloneConfigured,
      },
      null,
      2,
    ),
  );
  process.exit(2);
}

function run(script) {
  return spawnSync("npm", ["exec", "--prefix", "scripts", "tsx", "--", script, "--require-isolated-clone"], {
    cwd: root,
    encoding: "utf8",
    shell: true,
    env: { ...process.env, BUSINESS_REF_REQUIRE_ISOLATED_CLONE: "1" },
  });
}

const dry = run("scripts/business-reference-migration-dry-run.mjs");
const val = run("scripts/validate-business-ref-dry-run.mjs");
console.log(
  JSON.stringify(
    {
      ok: dry.status === 0 && val.status === 0,
      connectionSource: target.connectionSource,
      cloneUsed: target.cloneUsed,
      dryRunExit: dry.status,
      validateExit: val.status,
      artifactPath: "scripts/output/business-reference-migration-dry-run.json",
    },
    null,
    2,
  ),
);
process.exit(dry.status === 0 && val.status === 0 ? 0 : 1);
