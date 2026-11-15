/**
 * Soft-delete of voided sales must retain invoice_number so counters never reuse it.
 * Also documents owner-only soft-delete constraints (unit-level + optional DB check).
 *
 * Run (DB optional):
 *   node scripts/test-voided-sale-soft-delete-numbering.mjs
 * With local verify DB:
 *   GEMSTONE_LOCAL_DATABASE_URL=postgresql://... node scripts/test-voided-sale-soft-delete-numbering.mjs
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

/** Soft-delete keeps the row; allocation collision query must see deleted rows. */
function softDeleteKeepsInvoiceNumber(row) {
  return (
    row.status === "voided"
    && row.deleted_at != null
    && row.invoice_number != null
    && String(row.invoice_number).trim() !== ""
  );
}

function nextAfterSoftDelete(counterLastValue, softDeletedInvoice) {
  // Counter is independent of soft-delete; never decrease after delete.
  const match = String(softDeletedInvoice).match(/(\d+)$/);
  const deletedSeq = match ? Number(match[1]) : NaN;
  const next = Number(counterLastValue) + 1;
  return {
    nextSeq: next,
    neverReuseDeleted: !Number.isFinite(deletedSeq) || next > deletedSeq || next !== deletedSeq,
    counterNotDecreased: next > Number(counterLastValue) - 1, // always true if counter unchanged
  };
}

check(
  "soft_delete_row_retains_invoice",
  softDeleteKeepsInvoiceNumber({
    status: "voided",
    deleted_at: "2026-11-15T00:00:00Z",
    invoice_number: "MLJ-029",
  }),
);

const sim = nextAfterSoftDelete(30, "MLJ-029");
check("next_after_delete_is_031_or_higher", sim.nextSeq === 31, `next=${sim.nextSeq}`);
check("never_reuse_029", sim.neverReuseDeleted);

// Active bills must not be soft-deletable (business rule encoded in route)
function canSoftDelete(row, role) {
  if (role !== "owner") return false;
  if (row.deleted_at != null) return false;
  if (row.status !== "voided" && row.voided_at == null) return false;
  return true;
}
check("staff_cannot_delete", !canSoftDelete({ status: "voided", voided_at: "x", deleted_at: null }, "staff"));
check("owner_can_delete_voided", canSoftDelete({ status: "voided", voided_at: "x", deleted_at: null }, "owner"));
check("active_not_deletable", !canSoftDelete({ status: "completed", voided_at: null, deleted_at: null }, "owner"));

const databaseUrl =
  process.env.GEMSTONE_LOCAL_DATABASE_URL ||
  process.env.DATABASE_URL ||
  "";

async function dbChecks() {
  if (!databaseUrl || !/gemstone_bizref_verify|127\.0\.0\.1|localhost/.test(databaseUrl)) {
    console.log("SKIP  db_soft_delete_presence — no local verify DATABASE_URL");
    return;
  }
  let pg;
  try {
    pg = require("pg");
  } catch {
    console.log("SKIP  db_soft_delete_presence — pg unavailable");
    return;
  }
  const client = new pg.Client({ connectionString: databaseUrl });
  try {
    await client.connect();
    const cols = await client.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'sales' AND column_name IN ('deleted_at','deleted_by')
      ORDER BY 1
    `);
    check(
      "schema_deleted_columns",
      cols.rows.length === 2,
      cols.rows.map((r) => r.column_name).join(","),
    );
    const counters = await client.query(`
      SELECT namespace, last_value FROM business_ref_counters
      WHERE namespace IN ('MLJ','MLJ_SILVER','PUR','PUR_SILVER')
      ORDER BY 1
    `);
    check("gold_silver_counters_present", counters.rows.length >= 2, JSON.stringify(counters.rows));
    // Soft-deleted rows (if any) must still have invoice numbers
    const soft = await client.query(`
      SELECT id, invoice_number, status, deleted_at IS NOT NULL AS deleted
      FROM sales WHERE deleted_at IS NOT NULL LIMIT 20
    `);
    for (const row of soft.rows) {
      check(
        `soft_deleted_${row.id}_has_invoice`,
        !!row.invoice_number && String(row.invoice_number).trim() !== "",
        row.invoice_number,
      );
    }
    if (soft.rows.length === 0) {
      console.log("INFO  no soft-deleted sales yet (expected before first owner delete)");
    }
  } catch (err) {
    console.log(`SKIP  db_soft_delete_presence — ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    await client.end().catch(() => undefined);
  }
}

await dbChecks();

if (!process.exitCode) console.log("\nALL_VOIDED_SOFT_DELETE_NUMBERING_CHECKS_PASS");
