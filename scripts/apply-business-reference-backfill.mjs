/**
 * Business reference backfill + counter seeding (local test DB by default).
 *
 * Dry-run (no DML): npm exec --prefix scripts tsx -- scripts/apply-business-reference-backfill.mjs
 * Apply (local gemstone_bizref_verify only):
 *   $env:BUSINESS_REF_DRY_RUN_DATABASE_URL = 'postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify'
 *   $env:PGPASSWORD = '...'
 *   npm exec --prefix scripts tsx -- scripts/apply-business-reference-backfill.mjs --apply --require-isolated-clone
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { ITEM_TYPE_DISPLAY_PREFIX } from "../lib/jewellery-items/src/businessReferenceNumbering.ts";
import {
  buildBackfillPlan,
  loadBackfillRows,
  sliceBackfillApplyUpdates,
  validateBackfillPlanForApply,
} from "./lib/business-ref-backfill-apply.mjs";
import {
  connectionStringForLocalPool,
  parseRequireIsolatedClone,
  resolveBusinessRefLocalUrl,
  safeDatabaseTargetSummary,
} from "./lib/business-ref-local-db.mjs";
import { loadWorkspaceEnv } from "./lib/dry-run-db-target.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function buildPrefixCollisionNotes() {
  const byPrefix = new Map();
  for (const [key, prefix] of Object.entries(ITEM_TYPE_DISPLAY_PREFIX)) {
    const list = byPrefix.get(prefix) ?? [];
    list.push(key);
    byPrefix.set(prefix, list);
  }
  const notes = [];
  for (const [prefix, keys] of byPrefix) {
    if (keys.length > 1) notes.push(`Shared prefix ${prefix}: item types ${keys.join(", ")}`);
  }
  return notes;
}

async function runDryPlan(client) {
  const prefixCollisionNotes = buildPrefixCollisionNotes();
  const rows = await loadBackfillRows(client);
  const plan = buildBackfillPlan(rows, prefixCollisionNotes);
  const validation = validateBackfillPlanForApply(plan, rows);
  const slice = sliceBackfillApplyUpdates(plan);
  return { rows, plan, validation, slice, prefixCollisionNotes };
}

async function main() {
  loadWorkspaceEnv(root);
  const apply = process.argv.includes("--apply");
  const requireIsolated = parseRequireIsolatedClone();

  const { url: baseUrl, connectionSource } = resolveBusinessRefLocalUrl({ requireIsolated });
  const connectionString = connectionStringForLocalPool(baseUrl);
  const target = safeDatabaseTargetSummary(baseUrl);

  const require = createRequire(path.join(root, "lib", "db", "package.json"));
  const { Client } = require("pg");
  const client = new Client({
    connectionString,
    application_name: apply ? "business-ref-backfill-apply" : "business-ref-backfill-dry",
  });
  await client.connect();

  try {
    if (!apply) {
      const { plan, validation, slice } = await runDryPlan(client);
      console.log(
        JSON.stringify(
          {
            mode: "dry-run",
            connectionSource,
            databaseTarget: target,
            ok: validation.ok,
            abortReasons: validation.abortReasons,
            wouldUpdate: {
              purchases: slice.purchases.length,
              materialLots: slice.materialLots.length,
              products: slice.products.length,
              counterNamespaces: slice.counterNamespaces.length,
            },
            duplicateDisplayCodes: plan.duplicateDisplayCodes.length,
            purchaseNumberDuplicates: plan.purchaseNumberDuplicates.length,
          },
          null,
          2,
        ),
      );
      if (!validation.ok) process.exit(2);
      return;
    }

    await client.query("BEGIN");
    try {
      const { applyBusinessReferenceBackfillInTransaction } = await import(
        "./lib/business-ref-backfill-apply.mjs"
      );
      const result = await applyBusinessReferenceBackfillInTransaction(client, {
        prefixCollisionNotes: buildPrefixCollisionNotes(),
      });
      await client.query("COMMIT");
      console.log(
        JSON.stringify(
          {
            mode: "apply",
            connectionSource,
            databaseTarget: target,
            applied: result.applied,
            movementRefs: result.applied.movementRefs,
            counterNamespaces: result.plan.counterNamespaces.length,
          },
          null,
          2,
        ),
      );
    } catch (err) {
      await client.query("ROLLBACK");
      if (err.code === "BACKFILL_ABORT") {
        console.error(JSON.stringify({ mode: "apply", aborted: true, abortReasons: err.abortReasons }, null, 2));
        process.exit(2);
      }
      throw err;
    }
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
