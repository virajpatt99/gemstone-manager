/**
 * Read-only sanity check for business references on gemstone_bizref_verify.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  connectionStringForLocalPool,
  parseRequireIsolatedClone,
  resolveBusinessRefLocalUrl,
  safeDatabaseTargetSummary,
} from "./lib/business-ref-local-db.mjs";
import { loadWorkspaceEnv } from "./lib/dry-run-db-target.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
  loadWorkspaceEnv(root);
  parseRequireIsolatedClone();
  const { url } = resolveBusinessRefLocalUrl({ requireIsolated: true });
  const connectionString = connectionStringForLocalPool(url);
  const require = createRequire(path.join(root, "lib", "db", "package.json"));
  const { Client } = require("pg");
  const client = new Client({ connectionString, application_name: "verify-bizref-readonly" });
  await client.connect();
  try {
    const checks = [];

    const dupDisplay = await client.query(`
      SELECT display_code, COUNT(*)::int AS c FROM products
      WHERE display_code IS NOT NULL AND TRIM(display_code) <> ''
      GROUP BY display_code HAVING COUNT(*) > 1 LIMIT 5
    `);
    checks.push({ name: "product_display_code_unique", ok: dupDisplay.rows.length === 0, sample: dupDisplay.rows });

    const badPur = await client.query(`
      SELECT id, purchase_number FROM purchases
      WHERE purchase_number IS NULL OR purchase_number !~ '^PUR-[0-9]{4}$'
      ORDER BY id LIMIT 5
    `);
    checks.push({
      name: "purchase_number_format",
      ok: (await client.query(`SELECT COUNT(*)::int AS c FROM purchases WHERE purchase_number IS NULL OR purchase_number !~ '^PUR-[0-9]{4}$'`)).rows[0].c === 0,
      sample: badPur.rows,
    });

    const legacyMove = await client.query(`
      SELECT id, reference FROM stock_movements
      WHERE reference ~ '^PUR-[0-9]{6,}$' OR reference ~ '^ADJ-[0-9]{6}$'
      LIMIT 5
    `);
    checks.push({
      name: "stock_movements_no_legacy_refs",
      ok: legacyMove.rows.length === 0,
      sample: legacyMove.rows,
    });

    const summary = {
      databaseTarget: safeDatabaseTargetSummary(url),
      checks,
      allOk: checks.every((c) => c.ok),
    };
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.allOk) process.exit(2);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
