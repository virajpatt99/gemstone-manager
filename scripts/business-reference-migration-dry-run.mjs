/**
 * READ-ONLY business reference backfill dry-run — no DDL/DML.
 *
 * Clone verification (recommended before production migration approval):
 * 1. Create an isolated PostgreSQL copy (Supabase restore branch, pg_dump/restore, etc.).
 * 2. Set ONE of these env vars to the clone connection URL (never commit the value):
 *    - BUSINESS_REF_DRY_RUN_DATABASE_URL  (preferred)
 *    - DATABASE_CLONE_URL
 * 3. Unset or do not rely on DATABASE_URL for the dry-run shell session if you need
 *    to avoid hitting the primary; this script prefers clone vars over DATABASE_URL.
 * 4. For sign-off (no primary fallback): set BUSINESS_REF_REQUIRE_ISOLATED_CLONE=1
 *    or pass --require-isolated-clone
 * 5. Run: npm exec --prefix scripts tsx -- scripts/business-reference-migration-dry-run.mjs [--require-isolated-clone]
 * 6. Run: npm exec --prefix scripts tsx -- scripts/validate-business-ref-dry-run.mjs [--require-isolated-clone]
 *
 * Without --require-isolated-clone, falls back to DATABASE_URL when clone vars are unset (dev only).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  loadWorkspaceEnv,
  resolveDryRunDatabaseTarget,
  safeDatabaseTargetSummary,
} from "./lib/dry-run-db-target.mjs";
import { ITEM_TYPE_DISPLAY_PREFIX } from "../lib/jewellery-items/src/businessReferenceNumbering.ts";
import {
  analyzeBackfillDryRun,
  partitionProductsForDisplayCodeBackfill,
  proposeMaterialLotMappings,
  proposeProductMappings,
  proposePurchaseMappings,
} from "../lib/jewellery-items/src/businessReferenceBackfill.ts";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const outPath = path.join(root, "scripts", "output", "business-reference-migration-dry-run.json");

function buildPrefixCollisionNotes() {
  const byPrefix = new Map();
  for (const [key, prefix] of Object.entries(ITEM_TYPE_DISPLAY_PREFIX)) {
    const list = byPrefix.get(prefix) ?? [];
    list.push(key);
    byPrefix.set(prefix, list);
  }
  const notes = [];
  for (const [prefix, keys] of byPrefix) {
    if (keys.length > 1) {
      notes.push(`Shared prefix ${prefix}: item types ${keys.join(", ")}`);
    }
  }
  return notes;
}

async function main() {
  loadWorkspaceEnv(root);
  const prefixCollisionNotes = buildPrefixCollisionNotes();
  const target = resolveDryRunDatabaseTarget();
  const dbUrl = target.url;

  if (!dbUrl) {
    const offline = {
      generatedAt: new Date().toISOString(),
      readOnly: true,
      databaseConnected: false,
      requireIsolatedClone: target.requireIsolatedClone,
      isolatedCloneConfigured: target.isolatedCloneConfigured,
      message: target.requireIsolatedClone
        ? "Isolated clone required: set BUSINESS_REF_DRY_RUN_DATABASE_URL or DATABASE_CLONE_URL (no DATABASE_URL fallback)"
        : "No database URL configured — prefix analysis only",
      prefixCollisionNotes,
      itemTypesUsingCategoryFallbackCount: null,
    };
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(offline, null, 2), "utf8");
    console.log(JSON.stringify(offline, null, 2));
    if (target.requireIsolatedClone) process.exit(2);
    return;
  }

  const require = createRequire(path.join(root, "lib", "db", "package.json"));
  const { Client } = require("pg");
  const client = new Client({ connectionString: dbUrl, application_name: "business-ref-dry-run-readonly" });
  await client.connect();

  const products = (
    await client.query(
      `SELECT id, name, barcode, display_code, item_type_key, metal_type, category::text AS category
       FROM products ORDER BY id`,
    )
  ).rows;

  const purchases = (
    await client.query(
      `SELECT id, bill_number, purchase_number FROM purchases ORDER BY id`,
    )
  ).rows;

  const lots = (
    await client.query(
      `SELECT id, purchase_id, material_name, lot_code FROM material_stock_lots ORDER BY id`,
    )
  ).rows;

  const movementRefs = (
    await client.query(
      `SELECT reference, COUNT(*)::int AS count FROM stock_movements
       WHERE reference IS NOT NULL AND TRIM(reference) <> ''
       GROUP BY reference ORDER BY count DESC LIMIT 50`,
    )
  ).rows;

  const purchaseMaps = proposePurchaseMappings(purchases);
  const purchaseById = new Map(purchaseMaps.map((p) => [p.id, p]));
  const distinctItemTypes = (
    await client.query(
      `SELECT DISTINCT item_type_key FROM products WHERE item_type_key IS NOT NULL AND TRIM(item_type_key) <> ''`,
    )
  ).rows;
  const itemTypesUsingCategoryFallbackCount = distinctItemTypes.filter(
    (r) => !ITEM_TYPE_DISPLAY_PREFIX[String(r.item_type_key).trim()],
  ).length;

  const productPartition = partitionProductsForDisplayCodeBackfill(products);
  const existingAssigned = {
    displayCodes: products.map((p) => p.display_code),
    purchaseNumbers: purchases.map((p) => p.purchase_number),
    lotCodes: lots.map((l) => l.lot_code),
  };

  const productMaps = proposeProductMappings(products, undefined, existingAssigned);
  const lotMaps = proposeMaterialLotMappings(lots, purchaseById, existingAssigned);

  const analysis = analyzeBackfillDryRun(
    productMaps,
    purchaseMaps,
    lotMaps,
    prefixCollisionNotes,
    movementRefs.map((r) => ({ reference: r.reference, count: r.count })),
    existingAssigned,
  );

  await client.end();

  const report = {
    generatedAt: new Date().toISOString(),
    readOnly: true,
    databaseConnected: true,
    cloneUsed: target.cloneUsed,
    requireIsolatedClone: target.requireIsolatedClone,
    connectionSource: target.connectionSource,
    databaseTargetSummary: safeDatabaseTargetSummary(dbUrl),
    note: target.cloneUsed
      ? "Read-only dry-run against explicit clone URL"
      : "Dev fallback: DATABASE_URL (not for production sign-off — use clone vars + --require-isolated-clone)",
    totals: {
      products: products.length,
      productsEligibleForDisplayCodeBackfill: productPartition.eligible.length,
      productsSkippedDisplayCodeBackfill: productPartition.skipped.length,
      purchases: purchases.length,
      materialLots: lots.length,
    },
    productsSkippedDisplayCodeBackfill: productPartition.skipped,
    backfillEligibilityRule:
      "display_code backfill: non-empty barcode AND empty display_code (future column)",
    prefixCollisionNotes,
    itemTypesUsingCategoryFallbackCount,
    distinctItemTypeKeysInProducts: distinctItemTypes.map((r) => r.item_type_key),
    duplicateDisplayCodes: analysis.duplicateDisplayCodes,
    purchaseBillDuplicates: analysis.purchaseBillDuplicates,
    purchaseNumberDuplicates: analysis.purchaseNumberDuplicates,
    prefixAmbiguities: analysis.prefixAmbiguities,
    counterNamespaces: analysis.counterNamespaces,
    stockMovementReferencesPreserved: analysis.stockMovementReferenceSample,
    proposedMappings: {
      products: analysis.products,
      purchases: analysis.purchases,
      materialLots: analysis.materialLots,
    },
    concurrencyNote:
      "Post-migration: allocate via business_ref_counters UPDATE … RETURNING in one transaction per namespace; not exercised in dry-run",
    rollbackNote: "Nullable new columns only; revert app to ignore them; no PK/FK/barcode changes",
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
  console.log(
    JSON.stringify(
      {
        outPath,
        totals: report.totals,
        duplicateDisplayCodes: report.duplicateDisplayCodes.length,
        prefixAmbiguities: report.prefixAmbiguities.length,
        sampleProduct: analysis.products[0],
        samplePurchase: analysis.purchases[0],
        sampleLot: analysis.materialLots[0],
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
