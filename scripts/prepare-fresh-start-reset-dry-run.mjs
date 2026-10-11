/**
 * Pre-reset gate checklist (NO WRITES). Combines manifest + operator confirmations.
 *
 *   node scripts/prepare-fresh-start-reset-dry-run.mjs --target=configured --allow-configured-target
 *   node scripts/prepare-fresh-start-reset-dry-run.mjs --target=local-verify
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);

const manifestArgs = ["scripts/fresh-start-readonly-manifest.mjs", ...argv];
console.log("Step 1/3: read-only manifest…");
const manifestRun = spawnSync(process.execPath, manifestArgs, { cwd: root, encoding: "utf8" });
process.stdout.write(manifestRun.stdout || "");
process.stderr.write(manifestRun.stderr || "");
if (manifestRun.status !== 0) process.exit(manifestRun.status ?? 1);

const manifestPath = path.join(root, "scripts", "output", "fresh-start-manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

const plan = {
  generatedAt: new Date().toISOString(),
  mode: "DRY_RUN_ONLY",
  target: manifest.target,
  rowCounts: manifest.rowCounts,
  suggestedDeleteOrder: manifest.suggestedDeleteOrder,
  userRoleCounts: manifest.userRoleCounts,
  usersMinimal: manifest.usersMinimal,
  businessRefCounters: manifest.businessRefCounters,
  preserve: {
    ownerUserId: 1,
    schema: true,
    applicationEnvFiles: true,
    ownerAvatar: "review — keep unless explicitly approved for removal",
    essentialPermissions: true,
  },
  operatorDecisionsRequired: manifest.deletionOrderNotes?.requiresOperatorDecision ?? [],
  backupRequirements: [
    "Full pg_dump (schema + data) to encrypted offline storage",
    "Restore drill on a disposable clone — required before calling backup verified",
    "Storage bucket inventory for product images, avatars, bill PDFs",
  ],
  executionBlockedUntil: [
    "Backup restore verified on clone",
    "Written approval for manager account, audit_logs, sessions, counters, storage scope",
    "Explicit --execute flag matching manifest target host+database",
    "Never run execute-clean-shop-reset-6b5.mjs without refreshed plan JSON",
  ],
  destructiveExecution: "NOT_RUN",
};

const outPath = path.join(root, "scripts", "output", "fresh-start-dry-run-plan.json");
fs.writeFileSync(outPath, JSON.stringify(plan, null, 2), "utf8");

console.log("\nStep 2/3: dry-run plan written:", outPath);
console.log("Step 3/3: STOP — no DELETE/TRUNCATE/storage removal performed.");
console.log(
  JSON.stringify(
    {
      ok: true,
      targetTier: plan.target?.tier,
      userRoleCounts: plan.userRoleCounts,
      tablesWithRows: Object.entries(plan.rowCounts || {})
        .filter(([, c]) => typeof c === "number" && c > 0)
        .length,
      operatorDecisionsRequired: plan.operatorDecisionsRequired.length,
    },
    null,
    2,
  ),
);
