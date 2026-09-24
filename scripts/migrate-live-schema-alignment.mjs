import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

function loadEnv() {
  const envPath = path.join(root, ".env");
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i === -1) continue;
    const key = line.slice(0, i).trim();
    let val = line.slice(i + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

function maskUrl(url) {
  try {
    const u = new URL(url);
    if (u.password) u.password = "***";
    return u.toString();
  } catch {
    return "(configured)";
  }
}

async function tableExists(client, name) {
  const r = await client.query("SELECT to_regclass($1) AS reg", [`public.${name}`]);
  return r.rows[0].reg !== null;
}

async function getColumns(client, name) {
  const r = await client.query(
    `SELECT column_name, data_type, udt_name, is_nullable, column_default, ordinal_position
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [name],
  );
  return r.rows;
}

async function getRowCount(client, name) {
  const r = await client.query(`SELECT COUNT(*)::int AS n FROM public.${name}`);
  return r.rows[0].n;
}

const executed = [];

async function runSql(client, label, sql) {
  console.log(`\nEXECUTE [${label}]:\n${sql.trim()}\n`);
  await client.query(sql);
  executed.push({ label, sql: sql.trim() });
}

loadEnv();

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const dbUrl = process.env.DATABASE_URL ?? "";
const sbUrl = process.env.SUPABASE_URL ?? "";
const dbRef =
  dbUrl.match(/postgres\.([a-z0-9]+)/)?.[1] ??
  dbUrl.match(/@db\.([a-z0-9]+)\.supabase\.co/)?.[1] ??
  "";
const sbRef = sbUrl.match(/https?:\/\/([a-z0-9]+)\.supabase\.co/)?.[1] ?? "";

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 30000,
});

const beforeCounts = {};
const afterCounts = {};

try {
  await client.connect();
  console.log("=== PRE-MIGRATION CHECK ===");
  console.log("TARGET:", maskUrl(process.env.DATABASE_URL));
  console.log("PROJECT_REF_MATCH:", dbRef && sbRef && dbRef === sbRef ? "YES" : "NO");
  if (!dbRef || !sbRef || dbRef !== sbRef) {
    throw new Error("DATABASE_URL project ref does not match SUPABASE_URL — STOPPING");
  }

  for (const table of ["attendance", "staff_documents", "purchase_bills"]) {
    const exists = await tableExists(client, table);
    console.log(`\nTABLE: ${table}`);
    console.log("EXISTS:", exists ? "YES" : "NO");
    if (exists) {
      beforeCounts[table] = await getRowCount(client, table);
      console.log("ROW_COUNT:", beforeCounts[table]);
      console.log("COLUMNS:", JSON.stringify(await getColumns(client, table), null, 2));
    } else {
      beforeCounts[table] = null;
      console.log("ROW_COUNT: N/A (table missing)");
    }
  }

  const attendanceExists = await tableExists(client, "attendance");
  if (!attendanceExists) {
    throw new Error("attendance table missing — STOPPING (unexpected)");
  }

  const attendanceCols = await getColumns(client, "attendance");
  const hasWorkerName = attendanceCols.some((c) => c.column_name === "worker_name");

  console.log("\n=== PLANNED CHANGES ===");

  if (!hasWorkerName) {
    console.log("A. attendance: ADD worker_name, backfill from users.name, SET NOT NULL");
  } else {
    console.log("A. attendance: worker_name already exists — NO CHANGE");
  }

  if (!(await tableExists(client, "staff_documents"))) {
    console.log("B. staff_documents: CREATE TABLE + index");
  } else {
    console.log("B. staff_documents: already exists — INSPECT ONLY, NO ALTER");
  }

  if (!(await tableExists(client, "purchase_bills"))) {
    console.log("C. purchase_bills: CREATE LEGACY TABLE");
  } else {
    console.log("C. purchase_bills: already exists — INSPECT ONLY, NO ALTER");
  }

  console.log("\n=== APPLYING CHANGES ===");

  if (!hasWorkerName) {
    await runSql(
      client,
      "attendance_add_worker_name",
      `ALTER TABLE public.attendance ADD COLUMN worker_name TEXT`,
    );

    const backfill = await client.query(`
      UPDATE public.attendance a
      SET worker_name = u.name
      FROM public.users u
      WHERE a.user_id = u.id
        AND a.worker_name IS NULL
      RETURNING a.id
    `);
    console.log(`BACKFILL: updated ${backfill.rowCount} attendance row(s)`);
    executed.push({
      label: "attendance_backfill_worker_name",
      sql: "UPDATE public.attendance SET worker_name = users.name FROM users WHERE user_id = users.id AND worker_name IS NULL",
    });

    const nullRows = await client.query(`
      SELECT COUNT(*)::int AS n FROM public.attendance WHERE worker_name IS NULL
    `);
    if (nullRows.rows[0].n > 0) {
      const orphan = await client.query(`
        SELECT a.id, a.user_id FROM public.attendance a
        LEFT JOIN public.users u ON u.id = a.user_id
        WHERE a.worker_name IS NULL
      `);
      throw new Error(
        `Cannot SET NOT NULL: ${nullRows.rows[0].n} attendance row(s) still have NULL worker_name: ${JSON.stringify(orphan.rows)}`,
      );
    }

    await runSql(
      client,
      "attendance_worker_name_not_null",
      `ALTER TABLE public.attendance ALTER COLUMN worker_name SET NOT NULL`,
    );
  }

  if (!(await tableExists(client, "staff_documents"))) {
    await runSql(
      client,
      "create_staff_documents",
      `CREATE TABLE public.staff_documents (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        doc_type TEXT NOT NULL DEFAULT 'other',
        doc_name TEXT NOT NULL,
        storage_path TEXT NOT NULL,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
    );
    await runSql(
      client,
      "create_staff_documents_index",
      `CREATE INDEX staff_documents_user_id_idx ON public.staff_documents(user_id)`,
    );
  }

  if (!(await tableExists(client, "purchase_bills"))) {
    await runSql(
      client,
      "create_purchase_bills_legacy",
      `CREATE TABLE public.purchase_bills (
        id SERIAL PRIMARY KEY,
        bill_number TEXT NOT NULL,
        purchase_date DATE NOT NULL,
        seller_name TEXT NOT NULL,
        seller_mobile TEXT NOT NULL,
        seller_address TEXT,
        seller_city TEXT,
        id_proof_url TEXT,
        metal_type TEXT NOT NULL DEFAULT 'gold',
        item_description TEXT,
        gross_weight NUMERIC(10,3),
        net_weight NUMERIC(10,3),
        purity TEXT,
        metal_rate NUMERIC(12,2),
        metal_value NUMERIC(12,2),
        making_charge_deduction NUMERIC(12,2) NOT NULL DEFAULT 0,
        net_payable NUMERIC(12,2) NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'cash',
        notes TEXT,
        recorded_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
    );
  }

  console.log("\n=== POST-MIGRATION VERIFICATION ===");

  for (const table of ["attendance", "staff_documents", "purchase_bills"]) {
    const exists = await tableExists(client, table);
    console.log(`\nTABLE: ${table}`);
    console.log("EXISTS:", exists ? "YES" : "NO");
    if (!exists) throw new Error(`Post-check failed: ${table} missing`);
    afterCounts[table] = await getRowCount(client, table);
    console.log("ROW_COUNT:", afterCounts[table]);
    console.log("COLUMNS:", JSON.stringify(await getColumns(client, table), null, 2));
  }

  const nullWorker = await client.query(
    `SELECT COUNT(*)::int AS n FROM public.attendance WHERE worker_name IS NULL`,
  );
  console.log("\nattendance.worker_name NULL count:", nullWorker.rows[0].n);
  if (nullWorker.rows[0].n > 0) {
    throw new Error("Post-check failed: attendance.worker_name has NULL values");
  }

  console.log("\n=== EXECUTED SQL SUMMARY ===");
  for (const item of executed) {
    console.log(`--- ${item.label} ---`);
    console.log(item.sql);
  }

  console.log("\n=== ROW COUNT SUMMARY ===");
  for (const table of ["attendance", "staff_documents", "purchase_bills"]) {
    console.log(
      `${table}: before=${beforeCounts[table] ?? 0} after=${afterCounts[table] ?? 0}`,
    );
  }

  console.log("\nMIGRATION: SUCCESS");
} catch (err) {
  console.error("\nMIGRATION: FAILED");
  console.error(err.message);
  if (executed.length > 0) {
    console.error("\nPartially executed statements:");
    for (const item of executed) {
      console.error(`--- ${item.label} ---`);
      console.error(item.sql);
    }
  }
  process.exit(1);
} finally {
  await client.end();
}
