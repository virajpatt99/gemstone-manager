/**
 * One-time-safe migration: customers.user_id → users.id
 * Re-runs pre-audit; skips steps already applied.
 */
import pg from "pg";
import fs from "fs";
import path from "path";

const envPath = path.join(process.cwd(), ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^"|"$/g, "");
  }
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL not set");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

async function audit() {
  const dup = await client.query(`
    SELECT mobile, COUNT(*)::int AS cnt, array_agg(id ORDER BY id) AS ids
    FROM customers WHERE TRIM(mobile) <> ''
    GROUP BY mobile HAVING COUNT(*) > 1
  `);
  const ambiguous = await client.query(`
    SELECT u.id AS user_id, array_agg(c.id ORDER BY c.id) AS customer_ids
    FROM users u
    JOIN customers c ON c.mobile = u.mobile
    WHERE u.role = 'customer'
    GROUP BY u.id
    HAVING COUNT(c.id) > 1
  `);
  if (dup.rows.length > 0 || ambiguous.rows.length > 0) {
    console.error("PRE-MIGRATION CONFLICT — STOPPING");
    console.error(JSON.stringify({ duplicate_mobiles: dup.rows, ambiguous_users: ambiguous.rows }, null, 2));
    process.exit(1);
  }
  console.log("PRE-AUDIT: PASS (0 duplicate mobiles, 0 ambiguous user links)");
}

await audit();

const col = await client.query(`
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'customers' AND column_name = 'user_id'
`);
if (col.rows.length === 0) {
  await client.query(`
    ALTER TABLE customers
    ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
  `);
  console.log("STEP 1: Added customers.user_id column + FK");
} else {
  console.log("STEP 1: customers.user_id already exists — skipped");
}

const beforeBackfill = await client.query(`
  SELECT COUNT(*)::int AS n FROM customers WHERE user_id IS NOT NULL
`);
console.log(`LINKED BEFORE BACKFILL: ${beforeBackfill.rows[0].n}`);

const backfill = await client.query(`
  UPDATE customers c
  SET user_id = u.id
  FROM users u
  WHERE u.role = 'customer'
    AND c.user_id IS NULL
    AND c.mobile = u.mobile
    AND NOT EXISTS (
      SELECT 1 FROM customers c2 WHERE c2.mobile = c.mobile AND c2.id <> c.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM customers c3 WHERE c3.user_id = u.id AND c3.id <> c.id
    )
  RETURNING c.id AS customer_id, c.user_id
`);
console.log(`STEP 2: Backfilled ${backfill.rowCount} link(s):`, backfill.rows);

const invalidFk = await client.query(`
  SELECT c.id, c.user_id FROM customers c
  LEFT JOIN users u ON u.id = c.user_id
  WHERE c.user_id IS NOT NULL AND (u.id IS NULL OR u.role <> 'customer')
`);
if (invalidFk.rows.length > 0) {
  console.error("VALIDATION FAILED: invalid FK references", invalidFk.rows);
  process.exit(1);
}

const multiUser = await client.query(`
  SELECT user_id, COUNT(*)::int AS cnt, array_agg(id ORDER BY id) AS customer_ids
  FROM customers WHERE user_id IS NOT NULL
  GROUP BY user_id HAVING COUNT(*) > 1
`);
if (multiUser.rows.length > 0) {
  console.error("VALIDATION FAILED: user linked to multiple customers", multiUser.rows);
  process.exit(1);
}

const idx = await client.query(`
  SELECT 1 FROM pg_indexes WHERE indexname = 'customers_user_id_unique'
`);
if (idx.rows.length === 0) {
  await client.query(`
    CREATE UNIQUE INDEX customers_user_id_unique
    ON customers(user_id)
    WHERE user_id IS NOT NULL
  `);
  console.log("STEP 3: Created partial unique index customers_user_id_unique");
} else {
  console.log("STEP 3: Index customers_user_id_unique already exists — skipped");
}

const summary = await client.query(`
  SELECT
    (SELECT COUNT(*)::int FROM customers) AS customer_count,
    (SELECT COUNT(*)::int FROM customers WHERE user_id IS NOT NULL) AS linked_count,
    (SELECT COUNT(*)::int FROM users WHERE role = 'customer') AS customer_user_count,
    (SELECT COUNT(*)::int FROM users u WHERE u.role = 'customer'
      AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.user_id = u.id)) AS unlinked_customer_users,
    (SELECT COUNT(*)::int FROM sales) AS sales_count,
    (SELECT COUNT(*)::int FROM sales s LEFT JOIN customers c ON c.id = s.customer_id WHERE c.id IS NULL) AS orphan_sales
`);
console.log("VALIDATION SUMMARY:", summary.rows[0]);

await client.end();
console.log("MIGRATION: COMPLETE");
