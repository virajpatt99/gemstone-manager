/**
 * Phase 1 migration proof against a disposable local PostgreSQL only.
 *
 * Expects PHASE1_DISPOSABLE_DATABASE_URL (no production / Supabase URLs).
 * Example trust URL for ephemeral cluster:
 *   postgresql://mlj_disp@127.0.0.1:55432/mlj_phase1_disp
 *
 * Run:
 *   node scripts/test-phase1-disposable-pg-migration.mjs
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = require("pg");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed++;
}

function assertDisposableUrl(url) {
  const u = String(url || "");
  if (!u) throw new Error("PHASE1_DISPOSABLE_DATABASE_URL is not set");
  const lower = u.toLowerCase();
  if (lower.includes("supabase") || lower.includes("pooler.supabase") || lower.includes("render.com")) {
    throw new Error("Refusing non-disposable / hosted URL");
  }
  if (!(lower.includes("127.0.0.1") || lower.includes("localhost"))) {
    throw new Error("Disposable URL must target localhost/127.0.0.1");
  }
  return u;
}

async function q(client, sql, params) {
  return client.query(sql, params);
}

async function setupLegacyShape(client) {
  await q(client, `DROP SCHEMA public CASCADE`);
  await q(client, `CREATE SCHEMA public`);
  await q(client, `
    CREATE TABLE sales (
      id SERIAL PRIMARY KEY,
      customer_id INTEGER,
      sale_date DATE,
      total_amount TEXT,
      advance_paid TEXT,
      invoice_number TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await q(client, `
    CREATE UNIQUE INDEX sales_invoice_number_unique
    ON sales (invoice_number)
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) <> ''
  `);
  await q(client, `
    CREATE TABLE purchases (
      id SERIAL PRIMARY KEY,
      supplier_name TEXT,
      purchase_date DATE,
      bill_number TEXT NOT NULL,
      purchase_number TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await q(client, `
    CREATE UNIQUE INDEX purchases_purchase_number_unique
    ON purchases (purchase_number)
    WHERE purchase_number IS NOT NULL AND TRIM(purchase_number) <> ''
  `);
  await q(client, `
    CREATE TABLE material_stock_lots (
      id SERIAL PRIMARY KEY,
      lot_code TEXT,
      purchase_id INTEGER,
      notes TEXT
    )
  `);
  await q(client, `
    CREATE TABLE stock_movements (
      id SERIAL PRIMARY KEY,
      reference TEXT,
      notes TEXT
    )
  `);
  await q(client, `
    CREATE TABLE business_ref_counters (
      namespace TEXT PRIMARY KEY,
      last_value INTEGER NOT NULL DEFAULT 0,
      CONSTRAINT business_ref_counters_last_value_non_negative CHECK (last_value >= 0)
    )
  `);

  // Representative legacy fixtures (stable ids via explicit inserts).
  await q(client, `
    INSERT INTO sales (id, customer_id, sale_date, total_amount, advance_paid, invoice_number) VALUES
      (1, 1, '2024-01-01', '100', '0', NULL),
      (2, 1, '2024-01-02', '200', '0', 'MLJ-028'),
      (3, 1, '2024-01-03', '300', '0', 'MLJ-030'),
      (4, 1, '2024-06-01', '400', '0', 'MLJ-050'),
      (5, 1, '2024-07-01', '500', '0', 'MLJ-043')
  `);
  // Gold/Silver booked rows for post-migration coexistence (added after columns exist — seed as NULL book first).
  await q(client, `
    INSERT INTO purchases (id, supplier_name, purchase_date, bill_number, purchase_number) VALUES
      (1, 'Legacy Supplier', '2024-01-10', 'SUP-LEGACY-9', 'PUR-001'),
      (2, 'Other', '2024-02-01', 'SUP-22', NULL)
  `);
  await q(client, `
    INSERT INTO material_stock_lots (id, lot_code, purchase_id, notes)
    VALUES (1, 'LOT:PUR-001-001', 1, 'linked to PUR-001')
  `);
  await q(client, `
    INSERT INTO stock_movements (id, reference, notes)
    VALUES (1, 'PUR-001', 'movement refs purchase number text')
  `);
  await q(client, `
    INSERT INTO business_ref_counters (namespace, last_value) VALUES
      ('MLJ', 30),
      ('PUR', 1)
  `);
  // Explicit ids leave SERIAL sequences behind — advance them before later inserts.
  await q(client, `SELECT setval(pg_get_serial_sequence('sales', 'id'), (SELECT MAX(id) FROM sales))`);
  await q(client, `SELECT setval(pg_get_serial_sequence('purchases', 'id'), (SELECT MAX(id) FROM purchases))`);

  return {
    sales: await q(client, `SELECT id, invoice_number FROM sales ORDER BY id`),
    purchases: await q(
      client,
      `SELECT id, bill_number, purchase_number FROM purchases ORDER BY id`,
    ),
    lots: await q(client, `SELECT id, lot_code, purchase_id FROM material_stock_lots ORDER BY id`),
    moves: await q(client, `SELECT id, reference FROM stock_movements ORDER BY id`),
  };
}

async function applyPhase1Steps(client) {
  // Mirrors startupSchema steps 162–178 (Phase 1) without full app boot.
  await q(client, `ALTER TABLE purchases ALTER COLUMN bill_number DROP NOT NULL`);
  await q(client, `ALTER TABLE sales ADD COLUMN IF NOT EXISTS invoice_book TEXT`);
  await q(client, `ALTER TABLE purchases ADD COLUMN IF NOT EXISTS purchase_book TEXT`);
  await q(client, `DROP INDEX IF EXISTS sales_invoice_number_unique`);
  await q(client, `
    CREATE UNIQUE INDEX IF NOT EXISTS sales_invoice_book_number_unique
    ON sales (invoice_book, invoice_number)
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) <> ''
      AND invoice_book IS NOT NULL AND TRIM(invoice_book) <> ''
  `);
  await q(client, `DROP INDEX IF EXISTS purchases_purchase_number_unique`);
  await q(client, `
    CREATE UNIQUE INDEX IF NOT EXISTS purchases_purchase_book_number_unique
    ON purchases (purchase_book, purchase_number)
    WHERE purchase_number IS NOT NULL AND TRIM(purchase_number) <> ''
      AND purchase_book IS NOT NULL AND TRIM(purchase_book) <> ''
  `);
  await q(client, `
    CREATE INDEX IF NOT EXISTS sales_invoice_number_lookup
    ON sales (invoice_number)
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) <> ''
  `);
  await q(client, `
    CREATE INDEX IF NOT EXISTS purchases_purchase_number_lookup
    ON purchases (purchase_number)
    WHERE purchase_number IS NOT NULL AND TRIM(purchase_number) <> ''
  `);
  await q(client, `
    CREATE UNIQUE INDEX IF NOT EXISTS sales_invoice_number_legacy_null_book_unique
    ON sales (invoice_number)
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) <> ''
      AND (invoice_book IS NULL OR TRIM(invoice_book) = '')
  `);
  await q(client, `
    CREATE UNIQUE INDEX IF NOT EXISTS purchases_purchase_number_legacy_null_book_unique
    ON purchases (purchase_number)
    WHERE purchase_number IS NOT NULL AND TRIM(purchase_number) <> ''
      AND (purchase_book IS NULL OR TRIM(purchase_book) = '')
  `);
  await q(client, `
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_invoice_book_check') THEN
        ALTER TABLE sales ADD CONSTRAINT sales_invoice_book_check
          CHECK (invoice_book IS NULL OR invoice_book IN ('gold', 'silver'));
      END IF;
    END $$
  `);
  await q(client, `
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchases_purchase_book_check') THEN
        ALTER TABLE purchases ADD CONSTRAINT purchases_purchase_book_check
          CHECK (purchase_book IS NULL OR purchase_book IN ('gold', 'silver'));
      END IF;
    END $$
  `);

  const seedSql = (ns, floor, table, bookCol, numCol, book) => `
    INSERT INTO business_ref_counters (namespace, last_value)
    SELECT '${ns}', GREATEST(
      ${floor},
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(${numCol} FROM 5) AS INTEGER))
        FROM ${table}
        WHERE ${bookCol} = '${book}'
          AND ${numCol} ~ '^${ns.startsWith("MLJ") ? "MLJ" : "PUR"}-[0-9]+$'
      ), 0),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(${numCol} FROM 5) AS INTEGER))
        FROM ${table}
        WHERE (${bookCol} IS NULL OR TRIM(${bookCol}) = '')
          AND ${numCol} ~ '^${ns.startsWith("MLJ") ? "MLJ" : "PUR"}-[0-9]+$'
      ), 0)
    )
    ON CONFLICT (namespace) DO UPDATE
      SET last_value = GREATEST(business_ref_counters.last_value, EXCLUDED.last_value)
  `;
  // Match startup regex prefixes exactly (MLJ-/PUR-).
  await q(client, `
    INSERT INTO business_ref_counters (namespace, last_value)
    SELECT 'MLJ:GOLD', GREATEST(
      30,
      COALESCE((SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5) AS INTEGER)) FROM sales
        WHERE invoice_book = 'gold' AND invoice_number ~ '^MLJ-[0-9]+$'), 0),
      COALESCE((SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5) AS INTEGER)) FROM sales
        WHERE (invoice_book IS NULL OR TRIM(invoice_book) = '') AND invoice_number ~ '^MLJ-[0-9]+$'), 0)
    )
    ON CONFLICT (namespace) DO UPDATE
      SET last_value = GREATEST(business_ref_counters.last_value, EXCLUDED.last_value)
  `);
  await q(client, `
    INSERT INTO business_ref_counters (namespace, last_value)
    SELECT 'MLJ:SILVER', GREATEST(
      42,
      COALESCE((SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5) AS INTEGER)) FROM sales
        WHERE invoice_book = 'silver' AND invoice_number ~ '^MLJ-[0-9]+$'), 0),
      COALESCE((SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5) AS INTEGER)) FROM sales
        WHERE (invoice_book IS NULL OR TRIM(invoice_book) = '') AND invoice_number ~ '^MLJ-[0-9]+$'), 0)
    )
    ON CONFLICT (namespace) DO UPDATE
      SET last_value = GREATEST(business_ref_counters.last_value, EXCLUDED.last_value)
  `);
  await q(client, `
    INSERT INTO business_ref_counters (namespace, last_value)
    SELECT 'PUR:GOLD', GREATEST(
      9,
      COALESCE((SELECT MAX(CAST(SUBSTRING(purchase_number FROM 5) AS INTEGER)) FROM purchases
        WHERE purchase_book = 'gold' AND purchase_number ~ '^PUR-[0-9]+$'), 0),
      COALESCE((SELECT MAX(CAST(SUBSTRING(purchase_number FROM 5) AS INTEGER)) FROM purchases
        WHERE (purchase_book IS NULL OR TRIM(purchase_book) = '') AND purchase_number ~ '^PUR-[0-9]+$'), 0)
    )
    ON CONFLICT (namespace) DO UPDATE
      SET last_value = GREATEST(business_ref_counters.last_value, EXCLUDED.last_value)
  `);
  await q(client, `
    INSERT INTO business_ref_counters (namespace, last_value)
    SELECT 'PUR:SILVER', GREATEST(
      1,
      COALESCE((SELECT MAX(CAST(SUBSTRING(purchase_number FROM 5) AS INTEGER)) FROM purchases
        WHERE purchase_book = 'silver' AND purchase_number ~ '^PUR-[0-9]+$'), 0),
      COALESCE((SELECT MAX(CAST(SUBSTRING(purchase_number FROM 5) AS INTEGER)) FROM purchases
        WHERE (purchase_book IS NULL OR TRIM(purchase_book) = '') AND purchase_number ~ '^PUR-[0-9]+$'), 0)
    )
    ON CONFLICT (namespace) DO UPDATE
      SET last_value = GREATEST(business_ref_counters.last_value, EXCLUDED.last_value)
  `);
  void seedSql;
}

async function main() {
  const url = assertDisposableUrl(process.env.PHASE1_DISPOSABLE_DATABASE_URL);
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 8000 });
  await client.connect();

  const before = await setupLegacyShape(client);
  check("fixture_null_invoice", before.sales.rows.some((r) => r.id === 1 && r.invoice_number == null));
  check(
    "fixture_legacy_numbered_null_book",
    before.sales.rows.filter((r) => r.invoice_number).length >= 4,
  );
  check(
    "fixture_pur001",
    before.purchases.rows.some((r) => r.purchase_number === "PUR-001" && r.bill_number === "SUP-LEGACY-9"),
  );
  check("fixture_lot_refs_pur001", before.lots.rows[0]?.lot_code === "LOT:PUR-001-001");
  check("fixture_movement_refs_pur001", before.moves.rows[0]?.reference === "PUR-001");

  await applyPhase1Steps(client);
  check("startup_phase1_applied", true);

  // Existing records unchanged (numbers / supplier bills / lots / movements).
  const salesAfter = await q(client, `SELECT id, invoice_number, invoice_book FROM sales ORDER BY id`);
  const purchAfter = await q(
    client,
    `SELECT id, bill_number, purchase_number, purchase_book FROM purchases ORDER BY id`,
  );
  check(
    "sales_numbers_unchanged",
    JSON.stringify(salesAfter.rows.map((r) => [r.id, r.invoice_number])) ===
      JSON.stringify(before.sales.rows.map((r) => [r.id, r.invoice_number])),
  );
  check(
    "sales_books_still_null",
    salesAfter.rows.every((r) => r.invoice_book == null),
  );
  check(
    "purchase_pur001_unchanged",
    purchAfter.rows.find((r) => r.id === 1)?.purchase_number === "PUR-001"
      && purchAfter.rows.find((r) => r.id === 1)?.bill_number === "SUP-LEGACY-9"
      && purchAfter.rows.find((r) => r.id === 1)?.purchase_book == null,
  );
  const lotAfter = await q(client, `SELECT lot_code FROM material_stock_lots WHERE id=1`);
  const moveAfter = await q(client, `SELECT reference FROM stock_movements WHERE id=1`);
  check("lot_unchanged", lotAfter.rows[0]?.lot_code === "LOT:PUR-001-001");
  check("movement_unchanged", moveAfter.rows[0]?.reference === "PUR-001");

  // Indexes
  const idx = await q(
    client,
    `SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename IN ('sales','purchases') ORDER BY 1`,
  );
  const names = idx.rows.map((r) => r.indexname);
  check("global_sales_unique_dropped", !names.includes("sales_invoice_number_unique"));
  check("global_pur_unique_dropped", !names.includes("purchases_purchase_number_unique"));
  check("composite_sales_unique", names.includes("sales_invoice_book_number_unique"));
  check("composite_pur_unique", names.includes("purchases_purchase_book_number_unique"));
  check("legacy_sales_unique", names.includes("sales_invoice_number_legacy_null_book_unique"));
  check("legacy_pur_unique", names.includes("purchases_purchase_number_legacy_null_book_unique"));

  // CHECK accepts gold/silver/null; rejects other
  await q(client, `UPDATE sales SET invoice_book = 'gold' WHERE id = 4`);
  await q(client, `UPDATE sales SET invoice_book = 'silver' WHERE id = 5`);
  await q(client, `UPDATE sales SET invoice_book = NULL WHERE id = 2`);
  check("check_accepts_gold_silver_null", true);
  let rejected = false;
  try {
    await q(client, `UPDATE sales SET invoice_book = 'platinum' WHERE id = 1`);
  } catch {
    rejected = true;
  }
  check("check_rejects_other", rejected);

  // Cross-book same display number allowed; legacy null blocks duplicate null-book number
  await q(client, `
    INSERT INTO sales (customer_id, sale_date, total_amount, advance_paid, invoice_number, invoice_book)
    VALUES (1, '2025-01-01', '1', '0', 'MLJ-050', 'silver')
  `);
  check("cross_book_same_number_allowed", true);
  let legacyDup = false;
  try {
    await q(client, `
      INSERT INTO sales (customer_id, sale_date, total_amount, advance_paid, invoice_number, invoice_book)
      VALUES (1, '2025-01-02', '1', '0', 'MLJ-028', NULL)
    `);
  } catch {
    legacyDup = true;
  }
  check("legacy_null_book_dup_rejected", legacyDup);

  // Gold booked + legacy null same number: DB does not forbid (app-layer); document via attempt
  let goldVsLegacy = false;
  try {
    await q(client, `
      INSERT INTO sales (customer_id, sale_date, total_amount, advance_paid, invoice_number, invoice_book)
      VALUES (1, '2025-01-03', '1', '0', 'MLJ-028', 'gold')
    `);
    goldVsLegacy = true;
  } catch {
    goldVsLegacy = false;
  }
  check(
    "db_allows_gold_vs_legacy_null_same_number",
    goldVsLegacy,
    "expected app-layer guard; DB composite+legacy uniques do not cross-block",
  );

  const counters1 = await q(
    client,
    `SELECT namespace, last_value FROM business_ref_counters
     WHERE namespace IN ('MLJ:GOLD','MLJ:SILVER','PUR:GOLD','PUR:SILVER') ORDER BY 1`,
  );
  const map1 = Object.fromEntries(counters1.rows.map((r) => [r.namespace, Number(r.last_value)]));
  // Legacy null max sales invoice = 50 → both gold/silver seeds include 50; floors 30/42
  check("seed_mlj_gold", map1["MLJ:GOLD"] >= 50, `got ${map1["MLJ:GOLD"]}`);
  check("seed_mlj_silver", map1["MLJ:SILVER"] >= 50, `got ${map1["MLJ:SILVER"]}`);
  check("seed_pur_gold", map1["PUR:GOLD"] >= 9, `got ${map1["PUR:GOLD"]}`);
  check("seed_pur_silver", map1["PUR:SILVER"] >= 1, `got ${map1["PUR:SILVER"]}`);
  // PUR-001 legacy null raises silver/gold purchase seeds to at least 1; gold floor 9
  check("seed_pur_respects_pur001", map1["PUR:GOLD"] >= 9 && map1["PUR:SILVER"] >= 1);

  // Idempotent re-run
  await applyPhase1Steps(client);
  const counters2 = await q(
    client,
    `SELECT namespace, last_value FROM business_ref_counters
     WHERE namespace IN ('MLJ:GOLD','MLJ:SILVER','PUR:GOLD','PUR:SILVER') ORDER BY 1`,
  );
  const map2 = Object.fromEntries(counters2.rows.map((r) => [r.namespace, Number(r.last_value)]));
  check(
    "idempotent_counters_not_decreased",
    map2["MLJ:GOLD"] >= map1["MLJ:GOLD"]
      && map2["MLJ:SILVER"] >= map1["MLJ:SILVER"]
      && map2["PUR:GOLD"] >= map1["PUR:GOLD"]
      && map2["PUR:SILVER"] >= map1["PUR:SILVER"],
  );
  check(
    "idempotent_counters_stable",
    map2["MLJ:GOLD"] === map1["MLJ:GOLD"]
      && map2["MLJ:SILVER"] === map1["MLJ:SILVER"]
      && map2["PUR:GOLD"] === map1["PUR:GOLD"]
      && map2["PUR:SILVER"] === map1["PUR:SILVER"],
  );

  // Source parity: startupSchema still contains these steps
  const schema = readFileSync(
    path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"),
    "utf8",
  );
  check("source_step_171_legacy_sales", schema.includes("sales_invoice_number_legacy_null_book_unique"));
  check("source_step_178_pur_silver", schema.includes("'PUR:SILVER'") && schema.includes("step_178"));

  await client.end();

  if (failed > 0) {
    console.error(`\n${failed} disposable migration check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll Phase 1 disposable PostgreSQL migration checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
