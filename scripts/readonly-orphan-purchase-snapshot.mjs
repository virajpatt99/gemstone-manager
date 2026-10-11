/** Read-only snapshot of remaining purchase/material rows. No writes. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadWorkspaceEnv } from "./lib/dry-run-db-target.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

loadWorkspaceEnv(root);
const client = new Client({
  connectionString: process.env.DATABASE_URL,
  application_name: "readonly-orphan-purchase",
});
await client.connect();

const purchases = (
  await client.query(`
    SELECT id, bill_number, purchase_number, status, total_amount::float AS total_amount,
           amount_paid::float AS amount_paid, remaining_amount::float AS remaining_amount,
           payment_method, LEFT(COALESCE(notes, ''), 120) AS notes_prefix, created_at
    FROM purchases ORDER BY id
  `)
).rows;

const purchaseIds = purchases.map((p) => p.id);
const items = purchaseIds.length
  ? (
      await client.query(
        `SELECT id, purchase_id, intake_type, product_id, metal_type,
                LEFT(COALESCE(description, ''), 80) AS description_prefix, line_total, created_at
         FROM purchase_items WHERE purchase_id = ANY($1::int[]) ORDER BY id`,
        [purchaseIds],
      )
    ).rows
  : [];

const pays = purchaseIds.length
  ? (
      await client.query(
        `SELECT id, purchase_id, amount::float AS amount, payment_date, created_at
         FROM purchase_payments WHERE purchase_id = ANY($1::int[]) ORDER BY id`,
        [purchaseIds],
      )
    ).rows
  : [];

const lots = (
  await client.query(`
    SELECT id, purchase_id, purchase_item_id, material_name, metal_type, status,
           remaining_net_weight::float AS remaining_g, original_net_weight::float AS original_g, created_at
    FROM material_stock_lots ORDER BY id
  `)
).rows;

const lotIds = lots.map((l) => l.id);
const moves = lotIds.length
  ? (
      await client.query(
        `SELECT id, material_lot_id, movement_type, entity_type, entity_id,
                weight_delta::float AS weight_delta, created_at
         FROM material_lot_movements WHERE material_lot_id = ANY($1::int[]) ORDER BY id`,
        [lotIds],
      )
    ).rows
  : [];

const productsFromItem462 = (
  await client.query(`SELECT id FROM products WHERE source_purchase_item_id = 462`)
).rows;

const summary = {
  readOnly: true,
  generatedAt: new Date().toISOString(),
  productCount: (await client.query(`SELECT COUNT(*)::int AS c FROM products`)).rows[0].c,
  customerCount: (await client.query(`SELECT COUNT(*)::int AS c FROM customers`)).rows[0].c,
  purchaseCount: purchases.length,
  isOnlyPurchase442: purchases.length === 1 && purchases[0].id === 442,
  billNumberMatch: purchases[0]?.bill_number === "PUR-87282006",
  purchases,
  purchase_items: items,
  purchase_payments: pays,
  material_stock_lots: lots,
  material_lot_movements: moves,
  productsLinkedToItem462: productsFromItem462.map((r) => r.id),
};

await client.end();
const outPath = path.join(root, "scripts", "output", "orphan-purchase-snapshot.json");
fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), "utf8");
console.log(JSON.stringify({ ok: true, outPath, ...summary }, null, 2));
