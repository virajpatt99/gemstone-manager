/**
 * Ensures the E2E owner (same mobile/PIN contract as scripts/e2e-helpers.mjs) exists on
 * gemstone_bizref_verify only. Uses supabase-owner.sql hash for PIN 1234 — local verify DB only.
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OWNER_MOBILE, OWNER_PIN } from "./e2e-helpers.mjs";
import {
  assertLocalBizrefDatabaseUrl,
  connectionStringForLocalPool,
  parseRequireIsolatedClone,
  resolveBusinessRefLocalUrl,
} from "./lib/business-ref-local-db.mjs";

const KNOWN_1234_HASH =
  "$2b$10$FoiyDOkE2QFgnJuyP8r7/O3amdLD/kuVgUm1etyrnZUf2jdAwq0T6";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");
const requireScripts = createRequire(path.join(root, "scripts", "package.json"));
const bcrypt = requireScripts("bcryptjs");

export async function ensureE2eOwnerOnPool(pool) {
  if (OWNER_PIN !== "1234") {
    throw new Error("ensureE2eOwner supports OWNER_PIN 1234 only");
  }
  const { rows } = await pool.query(
    `SELECT id, mobile, role, status, pin_hash FROM users WHERE mobile = $1 LIMIT 1`,
    [OWNER_MOBILE],
  );
  if (rows.length === 0) {
    await pool.query(
      `INSERT INTO users (name, mobile, pin_hash, role, status)
       VALUES ($1, $2, $3, 'owner', 'active')`,
      ["Viraj", OWNER_MOBILE, KNOWN_1234_HASH],
    );
    console.log("e2e_owner: created owner row for e2e-helpers mobile");
    return;
  }
  const row = rows[0];
  const pinOk = await bcrypt.compare(OWNER_PIN, row.pin_hash);
  if (row.role !== "owner" || row.status === "inactive" || !pinOk) {
    await pool.query(
      `UPDATE users SET name = $1, pin_hash = $2, role = 'owner', status = 'active', updated_at = NOW()
       WHERE id = $3`,
      ["Viraj", KNOWN_1234_HASH, row.id],
    );
    await pool.query(`DELETE FROM session WHERE sess::text LIKE $1`, [`%"id":${row.id},%`]);
    console.log("e2e_owner: updated owner row for e2e login");
    return;
  }
  console.log("e2e_owner: already configured");
}

async function main() {
  const requireIsolated = parseRequireIsolatedClone();
  const { url: baseUrl } = resolveBusinessRefLocalUrl({ requireIsolated });
  assertLocalBizrefDatabaseUrl(baseUrl);
  const connectionString = connectionStringForLocalPool(baseUrl);
  const pool = new pg.Pool({ connectionString, max: 2 });
  try {
    const db = await pool.query("SELECT current_database() AS db");
    if (db.rows[0]?.db !== "gemstone_bizref_verify") {
      throw new Error(`Refusing database ${db.rows[0]?.db}`);
    }
    await ensureE2eOwnerOnPool(pool);
  } finally {
    await pool.end();
  }
}

if (process.argv[1]?.includes("ensure-e2e-owner-bizref-verify.mjs")) {
  main().catch((e) => {
    console.error(e?.message ?? e);
    process.exit(1);
  });
}
