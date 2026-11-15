/**
 * READ-ONLY audit of sold-product snapshot completeness vs live catalogue.
 *
 * Does NOT UPDATE/INSERT/DELETE. Does NOT invent values from live products.
 * Writes an exception report + optional proposed backfill SQL for human review.
 *
 * Run (against a review DB / dump only — not production unless explicitly approved):
 *   node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs \
 *     scripts/audit-sold-product-snapshots-readonly.mjs
 *
 * Env:
 *   DATABASE_URL — required
 *   AUDIT_ALLOW_HOST_SUBSTRING — optional safety gate (e.g. "localhost" or dump host)
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { loadWorkspaceEnv } = await import(
  pathToFileURL(path.join(root, "artifacts/api-server/scripts/load-workspace-env.mjs")).href
);
loadWorkspaceEnv();

const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = requireDb("pg");

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("BLOCKED: DATABASE_URL not available");
  process.exit(2);
}

const allowSub = process.env.AUDIT_ALLOW_HOST_SUBSTRING?.trim();
function hostOf(u) {
  try {
    return new URL(u.replace(/^postgresql:/i, "http:")).hostname;
  } catch {
    return "?";
  }
}
const host = hostOf(url);
if (allowSub && !host.includes(allowSub)) {
  console.error(`BLOCKED: host ${host} does not include AUDIT_ALLOW_HOST_SUBSTRING=${allowSub}`);
  process.exit(2);
}

const client = new Client({ connectionString: url, connectionTimeoutMillis: 20000 });
await client.connect();

const outDir = path.join(root, "scripts", "reports");
fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const reportPath = path.join(outDir, `sold-product-snapshot-exceptions-${stamp}.md`);
const backfillPath = path.join(outDir, `sold-product-snapshot-backfill-PROPOSED-${stamp}.sql`);

const rows = (
  await client.query(`
    SELECT
      s.id AS sale_id,
      s.invoice_number,
      s.invoice_book,
      s.sale_date,
      s.status AS sale_status,
      s.voided_at,
      si.id AS sale_item_id,
      si.product_id,
      si.pcs,
      si.gross_weight AS si_gross_weight,
      si.net_weight AS si_net_weight,
      si.purity AS si_purity,
      si.making_charge_type AS si_making_type,
      si.making_charge_value AS si_making_value,
      si.making_charge_amount AS si_making_amount,
      si.description AS si_description,
      si.product_name AS si_product_name,
      si.category AS si_category,
      si.item_type_key AS si_item_type_key,
      si.origin_type AS si_origin_type,
      si.barcode AS si_barcode,
      si.display_code AS si_display_code,
      si.huid AS si_huid,
      p.name AS live_name,
      p.category AS live_category,
      p.item_type_key AS live_item_type_key,
      p.origin_type AS live_origin_type,
      p.weight::text AS live_net_weight,
      p.gross_weight::text AS live_gross_weight,
      p.purity AS live_purity
    FROM sales s
    INNER JOIN sale_items si ON si.sale_id = s.id
    LEFT JOIN products p ON p.id = si.product_id
    WHERE s.deleted_at IS NULL
    ORDER BY s.id DESC, si.id ASC
  `)
).rows;

const legacyNoItems = (
  await client.query(`
    SELECT s.id AS sale_id, s.invoice_number, s.sale_date, s.product_id, p.name AS live_name
    FROM sales s
    LEFT JOIN products p ON p.id = s.product_id
    WHERE s.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM sale_items si WHERE si.sale_id = s.id)
    ORDER BY s.id
  `)
).rows;

function blank(v) {
  return v == null || String(v).trim() === "";
}

function norm(v) {
  return v == null ? "" : String(v).trim();
}

const exceptions = [];
const safeBackfill = [];

for (const r of rows) {
  const missing = [];
  const conflicts = [];
  const evidence = [];

  if (!blank(r.si_description)) evidence.push("sale_items.description");
  if (!blank(r.si_product_name)) evidence.push("sale_items.product_name");
  if (!blank(r.si_net_weight)) evidence.push("sale_items.net_weight");
  if (!blank(r.si_gross_weight)) evidence.push("sale_items.gross_weight");
  if (!blank(r.si_making_amount)) evidence.push("sale_items.making_charge_amount");
  if (!blank(r.si_purity)) evidence.push("sale_items.purity");
  if (!blank(r.si_barcode)) evidence.push("sale_items.barcode");

  if (blank(r.si_product_name) && blank(r.si_description)) missing.push("product_name/description");
  if (blank(r.si_net_weight) && blank(r.si_gross_weight)) missing.push("weights");
  if (blank(r.si_making_amount) && blank(r.si_making_value)) missing.push("making_charges");
  if (blank(r.si_purity)) missing.push("purity");
  if (blank(r.si_category)) missing.push("category_snapshot");
  if (blank(r.si_product_name)) missing.push("product_name_column");

  // Conflict = snapshotted identity differs from live catalogue (informational; not auto-fixed).
  if (!blank(r.si_product_name) && !blank(r.live_name) && norm(r.si_product_name) !== norm(r.live_name)) {
    conflicts.push(`product_name snap="${r.si_product_name}" live="${r.live_name}"`);
  }
  if (!blank(r.si_net_weight) && !blank(r.live_net_weight) && norm(r.si_net_weight) !== norm(r.live_net_weight)) {
    conflicts.push(`net_weight snap="${r.si_net_weight}" live="${r.live_net_weight}"`);
  }

  const hasIdentitySnap = !blank(r.si_product_name) || !blank(r.si_description);
  const hasPricingSnap = !blank(r.si_net_weight) || !blank(r.si_making_amount);
  // Safe automatic correction: copy description → product_name only. Never fill from live products.
  const safeFillProductName = blank(r.si_product_name) && !blank(r.si_description);
  const onlyIdentityColumnGap =
    missing.includes("product_name_column")
    && !missing.includes("weights")
    && !missing.includes("making_charges")
    && !missing.includes("purity")
    && !missing.includes("product_name/description");

  if (missing.length || conflicts.length) {
    exceptions.push({
      saleId: r.sale_id,
      invoiceNumber: r.invoice_number,
      productId: r.product_id,
      saleItemId: r.sale_item_id,
      missing,
      conflicts,
      evidence,
      automaticCorrectionSafe: safeFillProductName && onlyIdentityColumnGap,
      notes: hasIdentitySnap && hasPricingSnap
        ? "Line has bill-time pricing; catalogue identity columns may still be null (pre-hotfix)."
        : "Incomplete bill-time evidence on sale_items.",
    });
  }

  if (safeFillProductName) {
    const desc = String(r.si_description).replace(/'/g, "''");
    safeBackfill.push(
      `-- sale_item ${r.sale_item_id} / sale ${r.sale_id}: fill product_name from description only\n`
      + `UPDATE sale_items SET product_name = '${desc}' WHERE id = ${Number(r.sale_item_id)} AND (product_name IS NULL OR TRIM(product_name) = '');`,
    );
  }
}

for (const r of legacyNoItems) {
  exceptions.push({
    saleId: r.sale_id,
    invoiceNumber: r.invoice_number,
    productId: r.product_id,
    saleItemId: null,
    missing: ["no_sale_items_row"],
    conflicts: [],
    evidence: r.live_name ? ["products.name (live only — not authoritative)"] : [],
    automaticCorrectionSafe: false,
    notes: "Legacy header-only sale. Do not invent sale_items from current catalogue without verified invoice evidence.",
  });
}

const safeCount = exceptions.filter((e) => e.automaticCorrectionSafe).length;
const unsafeCount = exceptions.length - safeCount;

let md = `# Sold-product snapshot exception report\n\n`;
md += `- Generated: ${new Date().toISOString()}\n`;
md += `- Host: ${host}\n`;
md += `- sale_items scanned: ${rows.length}\n`;
md += `- legacy sales without sale_items: ${legacyNoItems.length}\n`;
md += `- exceptions: ${exceptions.length} (safe auto-fill candidates: ${safeCount}, unsafe/manual: ${unsafeCount})\n\n`;
md += `## Policy\n\n`;
md += `1. Authoritative: sale_items bill-time columns, then original invoice / historical bill evidence.\n`;
md += `2. Never overwrite from live products when evidence is missing.\n`;
md += `3. Safe automatic fill: \`product_name\` from existing \`sale_items.description\` only.\n`;
md += `4. Proposed SQL is for review — do not execute against production without approval.\n\n`;
md += `## Exceptions\n\n`;

for (const e of exceptions.slice(0, 5000)) {
  md += `### Sale ${e.saleId}${e.invoiceNumber ? ` / ${e.invoiceNumber}` : ""}\n`;
  md += `- Product id: ${e.productId}\n`;
  md += `- Sale item id: ${e.saleItemId ?? "—"}\n`;
  md += `- Missing: ${e.missing.join(", ") || "—"}\n`;
  md += `- Conflicts: ${e.conflicts.join("; ") || "—"}\n`;
  md += `- Evidence: ${e.evidence.join(", ") || "none"}\n`;
  md += `- Automatic correction safe: ${e.automaticCorrectionSafe ? "YES" : "NO"}\n`;
  md += `- Notes: ${e.notes}\n\n`;
}

fs.writeFileSync(reportPath, md, "utf8");

let sqlOut = `-- PROPOSED backfill — NOT EXECUTED\n-- Review and approve before any apply.\n-- Generated ${new Date().toISOString()} host=${host}\n\nBEGIN;\n\n`;
sqlOut += safeBackfill.join("\n") || "-- (no safe automatic fills)\n";
sqlOut += `\n-- COMMIT;  -- leave commented until approved\nROLLBACK;\n`;
fs.writeFileSync(backfillPath, sqlOut, "utf8");

await client.end();

console.log(JSON.stringify({
  host,
  saleItemsScanned: rows.length,
  legacyNoItems: legacyNoItems.length,
  exceptions: exceptions.length,
  safeAutoFillCandidates: safeCount,
  reportPath,
  backfillPath,
}, null, 2));
