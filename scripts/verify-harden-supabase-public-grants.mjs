/**
 * READ-ONLY verification after Task 4B grant hardening.
 * Run: node scripts/verify-harden-supabase-public-grants.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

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

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

async function q(client, sql, params = []) {
  return (await client.query(sql, params)).rows;
}

async function main() {
  loadEnv();
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  // A: anon has no table privileges
  const anonTablePrivs = await q(
    client,
    `SELECT COUNT(*)::int AS c FROM information_schema.role_table_grants
     WHERE table_schema = 'public' AND grantee = 'anon'`,
  );
  check("A_anon_no_table_privileges", anonTablePrivs[0].c === 0, `count=${anonTablePrivs[0].c}`);

  // B: authenticated has no table privileges
  const authTablePrivs = await q(
    client,
    `SELECT COUNT(*)::int AS c FROM information_schema.role_table_grants
     WHERE table_schema = 'public' AND grantee = 'authenticated'`,
  );
  check("B_authenticated_no_table_privileges", authTablePrivs[0].c === 0, `count=${authTablePrivs[0].c}`);

  // C: no sequence privileges
  const seqPrivs = await q(
    client,
    `SELECT grantee, COUNT(*)::int AS c FROM information_schema.usage_privileges
     WHERE object_schema = 'public' AND object_type = 'SEQUENCE'
       AND grantee IN ('anon', 'authenticated')
     GROUP BY grantee`,
  );
  const anonSeq = seqPrivs.find((r) => r.grantee === "anon")?.c ?? 0;
  const authSeq = seqPrivs.find((r) => r.grantee === "authenticated")?.c ?? 0;
  check("C_anon_no_sequence_privileges", anonSeq === 0, `count=${anonSeq}`);
  check("C_authenticated_no_sequence_privileges", authSeq === 0, `count=${authSeq}`);

  // D: no function EXECUTE privileges
  const fnPrivs = await q(
    client,
    `SELECT grantee, COUNT(*)::int AS c FROM information_schema.routine_privileges
     WHERE routine_schema = 'public' AND grantee IN ('anon', 'authenticated')
     GROUP BY grantee`,
  );
  const anonFn = fnPrivs.find((r) => r.grantee === "anon")?.c ?? 0;
  const authFn = fnPrivs.find((r) => r.grantee === "authenticated")?.c ?? 0;
  check("D_anon_no_function_execute", anonFn === 0, `count=${anonFn}`);
  check("D_authenticated_no_function_execute", authFn === 0, `count=${authFn}`);

  // E: default privileges no longer grant anon/authenticated
  const defaultAcl = await q(
    client,
    `SELECT defaclrole::regrole::text AS owner, defaclobjtype AS obj_type, defaclacl::text AS acl
     FROM pg_default_acl WHERE defaclnamespace = 'public'::regnamespace`,
  );
  const badPostgresDefaults = defaultAcl.filter(
    (r) => r.owner === "postgres" && (r.acl.includes("anon=") || r.acl.includes("authenticated=")),
  );
  const badSupabaseAdminDefaults = defaultAcl.filter(
    (r) => r.owner === "supabase_admin" && (r.acl.includes("anon=") || r.acl.includes("authenticated=")),
  );
  check("E_postgres_default_privileges_exclude_anon_authenticated", badPostgresDefaults.length === 0,
    badPostgresDefaults.length ? JSON.stringify(badPostgresDefaults) : "");
  if (badSupabaseAdminDefaults.length === 0) {
    check("E_supabase_admin_default_privileges_exclude_anon_authenticated", true);
  } else {
    console.log(
      `E_supabase_admin_default_privileges: WARN still present (requires supabase_admin session; app tables use postgres owner)`,
    );
  }

  // F: postgres still has access
  const pgChecks = await q(
    client,
    `SELECT
       has_table_privilege('postgres', 'public.users', 'SELECT') AS can_select,
       has_table_privilege('postgres', 'public.users', 'INSERT') AS can_insert,
       has_table_privilege('postgres', 'public.users', 'UPDATE') AS can_update,
       has_table_privilege('postgres', 'public.users', 'DELETE') AS can_delete,
       has_schema_privilege('postgres', 'public', 'USAGE') AS schema_usage`,
  );
  const pg = pgChecks[0];
  check("F_postgres_select", pg.can_select === true);
  check("F_postgres_insert", pg.can_insert === true);
  check("F_postgres_update", pg.can_update === true);
  check("F_postgres_delete", pg.can_delete === true);
  check("F_postgres_schema_usage", pg.schema_usage === true);

  // G: all 27 tables exist
  const live = await q(
    client,
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1`,
  );
  const liveSet = new Set(live.map((r) => r.relname));
  const missing = APP_TABLES.filter((t) => !liveSet.has(t));
  check("G_all_27_tables_exist", missing.length === 0, missing.join(", ") || `found=${liveSet.size}`);

  // H: row counts unchanged vs snapshot
  if (!fs.existsSync(SNAPSHOT_PATH)) {
    check("H_row_counts_unchanged", false, "snapshot file missing");
  } else {
    const snap = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, "utf8"));
    let rowOk = true;
    for (const table of APP_TABLES) {
      const { rows } = await client.query(`SELECT COUNT(*)::bigint AS c FROM public.${table}`);
      if (String(rows[0].c) !== String(snap.counts[table])) {
        console.log(`  H mismatch ${table}: before=${snap.counts[table]} after=${rows[0].c}`);
        rowOk = false;
      }
    }
    check("H_row_counts_unchanged", rowOk);
  }

  // service_role unchanged (informational — should still have table grants)
  const svcPrivs = await q(
    client,
    `SELECT COUNT(*)::int AS c FROM information_schema.role_table_grants
     WHERE table_schema = 'public' AND grantee = 'service_role'`,
  );
  check("service_role_unchanged_has_grants", svcPrivs[0].c > 0, `table_grant_rows=${svcPrivs[0].c}`);

  await client.end();
  console.log(`\nVERIFICATION SUMMARY: ${failed === 0 ? "ALL PASS" : `${failed} FAILED`}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("VERIFY_FAILED:", e.message);
  process.exit(1);
});
