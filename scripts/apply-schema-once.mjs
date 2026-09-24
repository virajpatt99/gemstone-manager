import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = require("pg");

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

function prepareSchemaSql(raw, { skipSessionDdl = false } = {}) {
  let sql = raw
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("\\restrict") || trimmed.startsWith("\\unrestrict")) {
        return false;
      }
      if (/^CREATE SCHEMA public;$/i.test(trimmed)) {
        return false;
      }
      return true;
    })
    .join("\n");

  if (skipSessionDdl) {
    sql = sql
      .replace(/CREATE TABLE public\.session \([\s\S]*?\);\s*/g, "")
      .replace(
        /ALTER TABLE ONLY public\.session\s+ADD CONSTRAINT session_pkey PRIMARY KEY \(sid\);\s*/g,
        "",
      )
      .replace(
        /CREATE INDEX "IDX_session_expire" ON public\.session USING btree \(expire\);\s*/g,
        "",
      );
  }

  return sql;
}

async function main() {
  loadEnv();
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }

  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 30000,
  });
  await client.connect();

  const coreTables = [
    "users",
    "customers",
    "products",
    "product_images",
    "sales",
    "sale_items",
    "payments",
    "historical_bills",
    "audit_logs",
    "session",
    "attendance",
    "purchases",
    "purchase_items",
    "purchase_payments",
    "staff_documents",
    "purchase_bills",
  ];

  const dbUrl = process.env.DATABASE_URL ?? "";
  const sbUrl = process.env.SUPABASE_URL ?? "";
  const dbRef =
    dbUrl.match(/postgres\.([a-z0-9]+)/)?.[1] ??
    dbUrl.match(/@db\.([a-z0-9]+)\.supabase\.co/)?.[1] ??
    "";
  const sbRef = sbUrl.match(/https?:\/\/([a-z0-9]+)\.supabase\.co/)?.[1] ?? "";
  console.log(
    `PROJECT_REF_MATCH: ${dbRef && sbRef && dbRef === sbRef ? "YES" : "NO"}`,
  );
  if (!dbRef || !sbRef || dbRef !== sbRef) {
    throw new Error("DATABASE_URL project ref does not match SUPABASE_URL");
  }

  console.log("PRE_CHECK");
  const existingBefore = [];
  let sessionPreExists = false;
  for (const table of coreTables) {
    const { rows } = await client.query(
      "SELECT to_regclass($1) AS reg",
      [`public.${table}`],
    );
    const status = rows[0].reg ?? "missing";
    console.log(`${table}: ${status}`);
    if (rows[0].reg) {
      if (table === "session") sessionPreExists = true;
      else existingBefore.push(table);
    }
  }
  if (existingBefore.length > 0) {
    throw new Error(
      `Application tables already exist (${existingBefore.join(", ")}); refusing to apply schema`,
    );
  }
  console.log(`DB_EMPTY: ${sessionPreExists ? "YES (session pre-provisioned)" : "YES"}`);
  if (sessionPreExists) {
    console.log(
      "WARN: public.session already exists (API bootstrap); skipping session DDL from schema",
    );
  }

  const schemaPath = path.join(root, "supabase-schema.sql");
  const ownerPath = path.join(root, "supabase-owner.sql");
  const schemaSql = prepareSchemaSql(fs.readFileSync(schemaPath, "utf8"), {
    skipSessionDdl: sessionPreExists,
  });

  console.log("APPLY_SCHEMA");
  await client.query(schemaSql);
  console.log("SCHEMA_OK");

  console.log("APPLY_OWNER");
  const ownerSql = fs.readFileSync(ownerPath, "utf8");
  await client.query(ownerSql);
  console.log("OWNER_OK");

  console.log("POST_CHECK_TABLES");
  const missingAfter = [];
  for (const table of coreTables) {
    const { rows } = await client.query(
      "SELECT to_regclass($1) AS reg",
      [`public.${table}`],
    );
    const status = rows[0].reg ?? "missing";
    console.log(`${table}: ${status}`);
    if (!rows[0].reg) missingAfter.push(table);
  }
  if (missingAfter.length > 0) {
    throw new Error(
      `Schema apply incomplete; missing tables: ${missingAfter.join(", ")}`,
    );
  }

  const { rows: ownerRows } = await client.query(
    "SELECT id, name, mobile, role FROM public.users WHERE role = 'owner' ORDER BY id LIMIT 5",
  );
  console.log(`OWNER_COUNT: ${ownerRows.length}`);
  for (const row of ownerRows) {
    console.log(`OWNER: id=${row.id} name=${row.name} mobile=${row.mobile} role=${row.role}`);
  }

  await client.end();
}

main().catch((err) => {
  console.error("FAILED");
  console.error(err.message?.split("\n")[0] ?? String(err));
  process.exit(1);
});
