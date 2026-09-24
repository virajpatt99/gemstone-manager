/**
 * Apply scripts/harden-supabase-public-grants.sql to live Supabase Postgres.
 * Snapshots row counts before apply for post-change verification.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

const SQL_PATH = path.join(root, "scripts", "harden-supabase-public-grants.sql");
const SNAPSHOT_PATH = path.join(root, "scripts", ".harden-grants-row-counts.json");

const APP_TABLES = [
  "attendance", "audit_logs", "customers", "exchange_replacement_items",
  "exchange_returned_items", "exchanges", "historical_bills", "material_adjustments",
  "material_lot_movements", "material_opening_records", "material_refinements",
  "material_stock_lots", "opening_stock_records", "payments", "product_images",
  "products", "purchase_bills", "purchase_items", "purchase_payments", "purchases",
  "sale_items", "sales", "session", "staff_documents", "stock_adjustments",
  "stock_movements", "users",
];

function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) throw new Error(".env not found");
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i === -1) continue;
    process.env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
}

async function snapshotCounts(client) {
  const counts = {};
  for (const table of APP_TABLES) {
    const { rows } = await client.query(`SELECT COUNT(*)::bigint AS c FROM public.${table}`);
    counts[table] = rows[0].c;
  }
  return counts;
}

async function main() {
  loadEnv();
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL not set");

  const sql = fs.readFileSync(SQL_PATH, "utf8");
  const partMarker = "-- ── Part 2:";
  const part1 = sql.slice(0, sql.indexOf(partMarker)).trim();
  const part2 = sql.slice(sql.indexOf(partMarker)).trim();

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  console.log("Snapshotting row counts before grant hardening...");
  const before = await snapshotCounts(client);
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify({ captured_at: new Date().toISOString(), counts: before }, null, 2));

  console.log("Applying Part 1 (postgres role, transactional)...");
  await client.query(part1);
  console.log("Part 1 applied successfully.");

  console.log("Applying Part 2 (supabase_admin default privileges)...");
  let part2Warning = null;
  try {
    await client.query(part2);
    console.log("Part 2 applied successfully.");
  } catch (err) {
    part2Warning = err.message;
    console.warn(`Part 2 skipped: ${part2Warning}`);
    console.warn("supabase_admin default privileges require a supabase_admin session on hosted Supabase.");
  }

  const after = await snapshotCounts(client);
  let mismatch = false;
  for (const table of APP_TABLES) {
    if (String(before[table]) !== String(after[table])) {
      console.error(`ROW COUNT MISMATCH on ${table}: before=${before[table]} after=${after[table]}`);
      mismatch = true;
    }
  }
  if (mismatch) {
    console.error("ABORT: row counts changed during grant hardening (unexpected).");
    process.exit(1);
  }
  console.log("Row counts unchanged across all 27 application tables.");
  if (part2Warning) {
    fs.writeFileSync(
      path.join(root, "scripts", ".harden-grants-part2-warning.json"),
      JSON.stringify({ warning: part2Warning, at: new Date().toISOString() }, null, 2),
    );
  }
  await client.end();
}

main().catch((e) => {
  console.error("APPLY_FAILED:", e.message);
  process.exit(1);
});
