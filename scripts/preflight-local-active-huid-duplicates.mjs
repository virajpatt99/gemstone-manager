/**
 * READ-ONLY local preflight: duplicate non-empty HUIDs among in-stock products.
 * Targets gemstone_bizref_verify @ localhost only. Never mutates data.
 *
 *   node scripts/preflight-local-active-huid-duplicates.mjs
 */
import pg from "pg";
import {
  assertLocalBizrefDatabaseUrl,
  isLocalLoopbackServerAddr,
  LOCAL_BIZREF_DB_NAME,
  safeDatabaseTargetSummary,
} from "./lib/business-ref-local-db.mjs";

const raw =
  process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim()
  || process.env.BUSINESS_REF_DRY_RUN_DATABASE_URL?.trim()
  || "postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify";

assertLocalBizrefDatabaseUrl(raw);
const u = new URL(raw.replace(/^postgres:/, "postgresql:"));
if (!u.password && process.env.PGPASSWORD) u.password = process.env.PGPASSWORD;
if (!u.password && process.env.GEMSTONE_LOCAL_PGPASSWORD) {
  u.password = process.env.GEMSTONE_LOCAL_PGPASSWORD;
}
if (!u.password) {
  console.error(
    "PREFLIGHT_BLOCKED: set session PGPASSWORD for local postgres "
    + "(gemstone_bizref_verify @ 127.0.0.1 only). No production URLs; no data changes.",
  );
  process.exit(3);
}

const client = new pg.Client({ connectionString: u.toString(), connectionTimeoutMillis: 8000 });
await client.connect();

try {
  const ident = await client.query(
    "select current_database() as db, inet_server_addr()::text as addr, pg_is_in_recovery() as standby",
  );
  const db = ident.rows[0].db;
  const addr = ident.rows[0].addr;
  console.log("target:", JSON.stringify(safeDatabaseTargetSummary(u.toString())));
  console.log("identity:", JSON.stringify(ident.rows[0]));
  if (db !== LOCAL_BIZREF_DB_NAME) throw new Error(`ABORT wrong database: ${db}`);
  if (!isLocalLoopbackServerAddr(addr)) throw new Error(`ABORT non-local addr: ${addr}`);

  const dupGroups = await client.query(`
    SELECT upper(btrim(huid)) AS huid_key,
           COUNT(*)::int AS product_count,
           array_agg(id ORDER BY id) AS product_ids,
           array_agg(quantity ORDER BY id) AS quantities,
           array_agg(COALESCE(status, '') ORDER BY id) AS statuses
    FROM products
    WHERE huid IS NOT NULL
      AND btrim(huid) <> ''
      AND quantity > 0
      AND COALESCE(status, '') <> 'sold'
      AND deactivated_at IS NULL
    GROUP BY upper(btrim(huid))
    HAVING COUNT(*) > 1
    ORDER BY huid_key
  `);

  const detail = await client.query(`
    SELECT p.id,
           p.name,
           upper(btrim(p.huid)) AS huid_key,
           p.huid,
           p.quantity,
           p.status,
           p.deactivated_at
    FROM products p
    WHERE p.huid IS NOT NULL
      AND btrim(p.huid) <> ''
      AND p.quantity > 0
      AND COALESCE(p.status, '') <> 'sold'
      AND p.deactivated_at IS NULL
      AND upper(btrim(p.huid)) IN (
        SELECT upper(btrim(huid))
        FROM products
        WHERE huid IS NOT NULL
          AND btrim(huid) <> ''
          AND quantity > 0
          AND COALESCE(status, '') <> 'sold'
          AND deactivated_at IS NULL
        GROUP BY upper(btrim(huid))
        HAVING COUNT(*) > 1
      )
    ORDER BY upper(btrim(p.huid)), p.id
  `);

  const indexExists = await client.query(`
    SELECT indexname
    FROM pg_indexes
    WHERE tablename = 'products'
      AND indexname = 'products_active_huid_unique'
  `);

  const report = {
    mode: "read_only",
    duplicate_group_count: dupGroups.rowCount,
    duplicate_groups: dupGroups.rows,
    duplicate_products: detail.rows,
    products_active_huid_unique_exists: indexExists.rowCount > 0,
  };
  console.log(JSON.stringify(report, null, 2));
  if (dupGroups.rowCount > 0) {
    console.error(
      `\nPREFLIGHT: ${dupGroups.rowCount} duplicate active HUID group(s) found. `
      + "Do not create products_active_huid_unique until resolved manually.",
    );
    process.exitCode = 2;
  } else {
    console.log("\nPREFLIGHT: no duplicate active in-stock HUIDs.");
  }
} finally {
  await client.end();
}
