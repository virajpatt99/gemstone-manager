/**
 * READ-ONLY: recompute backfill mappings from DB and compare to dry-run JSON.
 * Uses same URL priority as business-reference-migration-dry-run.mjs (clone vars first).
 * See scripts/reports/clone-verification-instructions.md.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  compareDryRunArtifactToLive,
  recomputeBackfillFromRows,
} from "./lib/validate-business-ref-artifact.mjs";
import {
  loadWorkspaceEnv,
  resolveDryRunDatabaseTarget,
  safeDatabaseTargetSummary,
} from "./lib/dry-run-db-target.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifactPath = path.join(root, "scripts", "output", "business-reference-migration-dry-run.json");

async function main() {
  loadWorkspaceEnv(root);
  const target = resolveDryRunDatabaseTarget();
  const dbUrl = target.url;

  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  const out = {
    validatedAt: new Date().toISOString(),
    artifactGeneratedAt: artifact.generatedAt,
    databaseTargetSummary: safeDatabaseTargetSummary(dbUrl),
    cloneUsed: target.cloneUsed,
    requireIsolatedClone: target.requireIsolatedClone,
    isolatedCloneConfigured: target.isolatedCloneConfigured,
    connectionSource: target.connectionSource,
    liveSession: null,
    counts: {},
    mismatches: [],
    purchaseBillMovementRefs: [],
    ok: false,
  };

  if (!dbUrl) {
    out.error = target.requireIsolatedClone
      ? "Isolated clone required but BUSINESS_REF_DRY_RUN_DATABASE_URL / DATABASE_CLONE_URL not set"
      : "No database URL configured";
    console.log(JSON.stringify(out, null, 2));
    process.exit(2);
  }

  if (!artifact.proposedMappings) {
    out.error = "Artifact has no proposedMappings — run business-reference-migration-dry-run.mjs against the clone first";
    console.log(JSON.stringify(out, null, 2));
    process.exit(2);
  }

  const require = createRequire(path.join(root, "lib", "db", "package.json"));
  const { Client } = require("pg");
  const client = new Client({ connectionString: dbUrl, application_name: "validate-biz-ref-dry-run" });
  await client.connect();

  const sess = await client.query(
    `SELECT current_database() AS db, current_user AS db_user,
            inet_server_addr()::text AS server_addr,
            version() AS pg_version`,
  );
  out.liveSession = {
    database: sess.rows[0].db,
    dbUser: sess.rows[0].db_user,
    serverAddr: sess.rows[0].server_addr,
    pgVersion: String(sess.rows[0].pg_version).split("\n")[0],
  };

  const products = (
    await client.query(
      `SELECT id, name, barcode, display_code, item_type_key, metal_type, category::text AS category FROM products ORDER BY id`,
    )
  ).rows;
  const purchases = (
    await client.query(`SELECT id, bill_number, purchase_number FROM purchases ORDER BY id`)
  ).rows;
  const lots = (
    await client.query(
      `SELECT id, purchase_id, material_name, lot_code FROM material_stock_lots ORDER BY id`,
    )
  ).rows;

  const live = recomputeBackfillFromRows({
    products,
    purchases,
    materialLots: lots,
    prefixCollisionNotes: artifact.prefixCollisionNotes ?? [],
    stockMovementRefs: artifact.stockMovementReferencesPreserved ?? [],
  });

  const compared = compareDryRunArtifactToLive(live, artifact);
  out.counts = compared.counts;
  out.mismatches = compared.mismatches;

  const purBill = purchases.find((p) => p.bill_number === "PUR-87282006");
  if (purBill) {
    const refs = await client.query(
      `SELECT reference, COUNT(*)::int AS c FROM stock_movements
       WHERE reference ILIKE $1 GROUP BY reference`,
      [`%87282006%`],
    );
    out.purchaseBillMovementRefs = refs.rows;
    const matRefs = await client.query(
      `SELECT id FROM material_stock_lots WHERE purchase_id = $1`,
      [purBill.id],
    );
    out.materialLotsOnPurchase442 = matRefs.rows.map((r) => r.id);
    const matMov = await client.query(
      `SELECT reference, movement_type, material_lot_id FROM material_lot_movements
       WHERE entity_type = 'purchase' AND entity_id = $1`,
      [purBill.id],
    );
    out.materialLotMovementsForPurchase442 = matMov.rows;
  }

  await client.end();
  out.ok = out.mismatches.length === 0;
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
