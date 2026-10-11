/**
 * Local PostgreSQL apply smoke test (single transaction, ROLLBACK — no persistent changes).
 *
 *   $env:BUSINESS_REF_DRY_RUN_DATABASE_URL = 'postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify'
 *   $env:PGPASSWORD = '...'
 *   npm exec --prefix scripts tsx -- scripts/test-business-reference-backfill-apply-local.mjs --require-isolated-clone
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { applyBusinessReferenceBackfillInTransaction } from "./lib/business-ref-backfill-apply.mjs";
import {
  connectionStringForLocalPool,
  parseRequireIsolatedClone,
  resolveBusinessRefLocalUrl,
} from "./lib/business-ref-local-db.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireIsolated = parseRequireIsolatedClone();

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

async function main() {
  const { url: baseUrl } = resolveBusinessRefLocalUrl({ requireIsolated });
  const connectionString = connectionStringForLocalPool(baseUrl);
  const require = createRequire(path.join(root, "lib", "db", "package.json"));
  const { Client } = require("pg");
  const client = new Client({ connectionString, application_name: "bizref-apply-local-test" });
  await client.connect();

  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const bill = `__bizref_apply_${runId}__`;
  const barcode = `__bizref_bc_${runId}__`;

  try {
    await client.query("BEGIN");

    const pur = await client.query(
      `INSERT INTO purchases (
         bill_number, purchase_date, supplier_name, total_amount, amount_paid, remaining_amount, status
       ) VALUES ($1, CURRENT_DATE, $2, 100, 0, 100, 'pending') RETURNING id`,
      [bill, `Apply test supplier ${runId}`],
    );
    const purchaseId = pur.rows[0].id;

    const lot = await client.query(
      `INSERT INTO material_stock_lots (
         purchase_id, material_name, metal_type, purity, net_weight, pcs, lot_origin,
         remaining_net_weight, original_net_weight, status
       ) VALUES ($1, 'Apply test material', 'gold', '22K', '1', 1, 'purchase', '1', '1', 'available') RETURNING id`,
      [purchaseId],
    );
    const lotId = lot.rows[0].id;

    const prod = await client.query(
      `INSERT INTO products (name, category, barcode, metal_type, purity, weight, quantity, status, item_type_key)
       VALUES ($1, 'rings', $2, 'gold', '22K', '1.000', 1, 'in_stock', 'vinti') RETURNING id`,
      [`Apply test product ${runId}`, barcode],
    );
    const productId = prod.rows[0].id;

    const result = await applyBusinessReferenceBackfillInTransaction(client);

    const afterPur = await client.query(`SELECT purchase_number, bill_number FROM purchases WHERE id = $1`, [
      purchaseId,
    ]);
    const afterLot = await client.query(`SELECT lot_code FROM material_stock_lots WHERE id = $1`, [lotId]);
    const afterProd = await client.query(`SELECT display_code, barcode FROM products WHERE id = $1`, [productId]);

    check("purchase_number_set", /^PUR-\d{4}$/.test(afterPur.rows[0].purchase_number ?? ""));
    check("bill_number_unchanged", afterPur.rows[0].bill_number === bill);
    check(
      "lot_code_linked",
      String(afterLot.rows[0].lot_code ?? "").startsWith(`LOT-${afterPur.rows[0].purchase_number}-`),
    );
    check("display_code_set", /^GR\d{4}$/.test(afterProd.rows[0].display_code ?? ""));
    check("barcode_unchanged", afterProd.rows[0].barcode === barcode);
    check("counters_upserted", result.applied.countersUpserted >= 1);

    await client.query("ROLLBACK");
    check("rollback_ok", true);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    await client.end();
  }

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nLocal backfill apply transaction test passed (rolled back)");
}

main().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
