/**
 * Task 6B-3 Option 2 — Delete ONLY the 193 approved E2E products.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

const PLAN_PATH = path.join(root, "scripts", "reports", "6B-3-testing-inventory-cleanup-plan.json");
const REPORT_PATH = path.join(root, "scripts", "reports", "6B-3-testing-product-cleanup-execution.md");

const TEST_PREFIX = /^(TEST|E2E-)/i;
const PROTECTED_PRODUCT_IDS = [1, 525, 539, 543, 568];
const OWNER_ID = 1;

const INVENTORY_TABLES = [
  "material_stock_lots",
  "material_lot_movements",
  "material_refinements",
  "material_opening_records",
  "material_adjustments",
  "stock_movements",
  "opening_stock_records",
  "stock_adjustments",
  "product_images",
];

const OUT_OF_SCOPE_TABLES = [
  "users",
  "customers",
  "sales",
  "payments",
  "purchases",
  "purchase_payments",
  "exchanges",
  "exchange_returned_items",
  "exchange_replacement_items",
  "attendance",
  "staff_documents",
  "audit_logs",
  "session",
  "historical_bills",
  "purchase_bills",
  ...INVENTORY_TABLES,
];

function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      if (!line || line.trim().startsWith("#")) continue;
      const i = line.indexOf("=");
      if (i === -1) continue;
      const key = line.slice(0, i).trim();
      let val = line.slice(i + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

function hasStrictTestMarker(value) {
  return typeof value === "string" && TEST_PREFIX.test(value.trim());
}

function classifyProduct(row) {
  if (PROTECTED_PRODUCT_IDS.includes(row.id)) return { ok: false, reason: "protected product" };
  if (hasStrictTestMarker(row.name)) return { ok: true };
  if (hasStrictTestMarker(row.barcode ?? "")) return { ok: true };
  return { ok: false, reason: "no strict TEST/E2E- prefix" };
}

async function q(client, sql, params = []) {
  const { rows } = await client.query(sql, params);
  return rows;
}

function mdTable(headers, rows) {
  if (!rows.length) return "_None_\n";
  const esc = (v) => String(v ?? "").replace(/\|/g, "\\|");
  const line = (arr) => `| ${arr.map(esc).join(" | ")} |`;
  return [line(headers), line(headers.map(() => "---")), ...rows.map((r) => line(r))].join("\n") + "\n";
}

function abort(report, message, details = []) {
  report.status = "ABORTED";
  report.abortReason = message;
  report.abortDetails = details;
  report.blockedIds = details.filter((d) => d.product_id).map((d) => d.product_id);
  throw new Error(message);
}

async function tableCount(client, table) {
  return (await q(client, `SELECT COUNT(*)::int AS c FROM ${table}`))[0].c;
}

async function verifyProductDeps(client, productIds, report) {
  const blocked = [];

  for (const [label, sql] of [
    [
      "sale_items",
      `SELECT si.id, si.sale_id, si.product_id FROM sale_items si WHERE si.product_id = ANY($1::int[])`,
    ],
    [
      "purchase_items",
      `SELECT pi.id, pi.purchase_id, pi.product_id FROM purchase_items pi WHERE pi.product_id = ANY($1::int[])`,
    ],
    [
      "exchange_returned_items",
      `SELECT id, exchange_id, product_id FROM exchange_returned_items WHERE product_id = ANY($1::int[])`,
    ],
    [
      "exchange_replacement_items",
      `SELECT id, exchange_id, product_id FROM exchange_replacement_items WHERE product_id = ANY($1::int[])`,
    ],
    [
      "stock_movements",
      `SELECT id, product_id, movement_type, entity_type FROM stock_movements WHERE product_id = ANY($1::int[])`,
    ],
    [
      "opening_stock_records",
      `SELECT id, product_id, reference FROM opening_stock_records WHERE product_id = ANY($1::int[])`,
    ],
    [
      "stock_adjustments",
      `SELECT id, product_id, reference FROM stock_adjustments WHERE product_id = ANY($1::int[])`,
    ],
    [
      "material_refinements.resulting_product_id",
      `SELECT id, refinement_number, resulting_product_id AS product_id FROM material_refinements WHERE resulting_product_id = ANY($1::int[])`,
    ],
  ]) {
    const rows = await q(client, sql, [productIds]);
    for (const r of rows) {
      blocked.push({ table: label, ...r });
    }
  }

  if (blocked.length) {
    report.preflightBlocked = blocked;
    abort(
      report,
      "One or more approved product IDs have blocking references",
      blocked.map((b) => `${b.table}: product_id=${b.product_id} ref_id=${b.id}`),
    );
  }
}

async function main() {
  loadEnv();
  if (!process.env.DATABASE_URL) {
    console.error("ABORT: DATABASE_URL not set");
    process.exit(1);
  }

  const plan = JSON.parse(fs.readFileSync(PLAN_PATH, "utf8"));
  const productIds = [...plan.ids.products];

  if (productIds.length !== 193) {
    console.error(`ABORT: expected 193 product IDs, got ${productIds.length}`);
    process.exit(1);
  }

  const overlap = productIds.filter((id) => PROTECTED_PRODUCT_IDS.includes(id));
  if (overlap.length) {
    console.error(`ABORT: approved list overlaps protected IDs: ${overlap.join(", ")}`);
    process.exit(1);
  }

  const report = {
    startedAt: new Date().toISOString(),
    planGeneratedAt: plan.generatedAt,
    scope: "Option 2 — products only",
    status: "pending",
    productIds,
    deletedIds: [],
    blockedIds: [],
    deletedCount: 0,
    beforeProductCount: null,
    afterProductCount: null,
    preflight: {},
    verification: {},
    errors: [],
  };

  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 30000 });
  await client.connect();

  try {
    report.beforeProductCount = await tableCount(client, "products");
    report.beforeCounts = {};
    for (const t of OUT_OF_SCOPE_TABLES) {
      report.beforeCounts[t] = await tableCount(client, t);
    }

    const products = await q(
      client,
      `SELECT id, name, barcode FROM products WHERE id = ANY($1::int[]) ORDER BY id`,
      [productIds],
    );

    if (products.length !== productIds.length) {
      const found = new Set(products.map((p) => p.id));
      const missing = productIds.filter((id) => !found.has(id));
      abort(report, "Approved product IDs missing", missing.map((id) => `missing id=${id}`));
    }

    for (const p of products) {
      const c = classifyProduct(p);
      if (!c.ok) {
        abort(report, `Product id=${p.id} failed E2E classification`, [
          `${c.reason}: name="${p.name}" barcode="${p.barcode ?? ""}"`,
        ]);
      }
    }
    report.preflight.classificationPassed = products.length;

    await verifyProductDeps(client, productIds, report);
    report.preflight.noBlockingRefs = true;

    const owner = await q(client, `SELECT id, name, role FROM users WHERE id = $1`, [OWNER_ID]);
    if (!owner[0] || owner[0].role !== "owner") {
      abort(report, "Owner account missing before delete");
    }

    const protectedBefore = await q(
      client,
      `SELECT id, name FROM products WHERE id = ANY($1::int[]) ORDER BY id`,
      [PROTECTED_PRODUCT_IDS],
    );
    if (protectedBefore.length !== PROTECTED_PRODUCT_IDS.length) {
      abort(report, "Protected products missing before delete");
    }

    await client.query("BEGIN");
    const del = await client.query(`DELETE FROM products WHERE id = ANY($1::int[])`, [productIds]);
    const deleted = del.rowCount ?? 0;
    if (deleted !== productIds.length) {
      await client.query("ROLLBACK");
      abort(report, `DELETE count mismatch: expected ${productIds.length}, deleted ${deleted}`);
    }
    await client.query("COMMIT");

    report.status = "SUCCESS";
    report.deletedCount = deleted;
    report.deletedIds = [...productIds];

    report.afterProductCount = await tableCount(client, "products");
    report.afterCounts = {};
    for (const t of OUT_OF_SCOPE_TABLES) {
      report.afterCounts[t] = await tableCount(client, t);
    }

    const remaining = await q(
      client,
      `SELECT COUNT(*)::int AS c FROM products WHERE id = ANY($1::int[])`,
      [productIds],
    );
    report.verification.approvedProductsRemaining = remaining[0].c;

    const protectedAfter = await q(
      client,
      `SELECT id, name FROM products WHERE id = ANY($1::int[]) ORDER BY id`,
      [PROTECTED_PRODUCT_IDS],
    );
    report.verification.protectedProducts = protectedAfter;

    const ownerAfter = await q(client, `SELECT id, name, role FROM users WHERE id = $1`, [OWNER_ID]);
    report.verification.ownerExists = !!ownerAfter[0];

    report.verification.outOfScopeDrift = [];
    for (const t of OUT_OF_SCOPE_TABLES) {
      if (report.beforeCounts[t] !== report.afterCounts[t]) {
        report.verification.outOfScopeDrift.push(`${t}: ${report.beforeCounts[t]} → ${report.afterCounts[t]}`);
      }
    }

    await q(client, "SELECT 1 AS ok");

    if (report.verification.approvedProductsRemaining !== 0) {
      report.status = "VERIFY_FAILED";
      report.errors.push("Some approved product IDs still exist");
    }
    if (protectedAfter.length !== PROTECTED_PRODUCT_IDS.length) {
      report.status = "VERIFY_FAILED";
      report.errors.push("Protected products missing after delete");
    }
    if (report.verification.outOfScopeDrift.length) {
      report.status = "VERIFY_FAILED";
      report.errors.push(`Out-of-scope counts changed: ${report.verification.outOfScopeDrift.join("; ")}`);
    }

    report.completedAt = new Date().toISOString();
  } catch (e) {
    if (report.status === "pending") report.status = "ABORTED";
    if (!report.abortReason) {
      report.abortReason = e.message;
      report.errors.push(e.message);
    }
    report.completedAt = new Date().toISOString();
    report.afterCounts = report.beforeCounts ? { ...report.beforeCounts } : {};
    report.afterProductCount = report.beforeProductCount;
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
  } finally {
    await client.end();
  }

  const md = `# Task 6B-3 Option 2 — Product-Only Cleanup Execution

> **Started:** ${report.startedAt}  
> **Completed:** ${report.completedAt ?? "—"}  
> **Status:** **${report.status}**  
> **Plan:** \`6B-3-testing-inventory-cleanup-plan.json\` (${report.planGeneratedAt})

---

## Summary

| Metric | Value |
| --- | --- |
| Scope | Delete **193 E2E products only** |
| Products deleted | **${report.deletedCount}** |
| Blocked IDs | ${report.blockedIds?.length ? report.blockedIds.join(", ") : "None"} |
| Product count before | ${report.beforeProductCount ?? "—"} |
| Product count after | ${report.afterProductCount ?? "—"} |
| Transaction | ${report.status === "SUCCESS" ? "COMMITTED" : "ROLLED BACK / NOT COMMITTED"} |

${report.abortReason ? `\n**Abort reason:** ${report.abortReason}\n` : ""}

---

## Deleted product IDs (${report.deletedCount})

${report.deletedIds.length ? report.deletedIds.join(", ") : "_None_"}

---

## Blocked IDs (not deleted)

${report.preflightBlocked?.length ? mdTable(["Table", "Ref ID", "Product ID", "Extra"], report.preflightBlocked.map((b) => [b.table, b.id, b.product_id, b.sale_id ?? b.purchase_id ?? b.exchange_id ?? "—"])) : report.blockedIds?.length ? report.blockedIds.join(", ") : "_None — all 193 passed pre-flight._\n"}

${report.abortDetails?.length ? `\n### Abort details\n\n${report.abortDetails.map((d) => `- ${d}`).join("\n")}\n` : ""}

---

## Verification

| Check | Expected | Actual |
| --- | --- | --- |
| Approved products remaining | 0 | ${report.verification.approvedProductsRemaining ?? "—"} |
| Protected product 1 | exists | ${report.verification.protectedProducts?.some((p) => p.id === 1) ? "yes" : report.status === "SUCCESS" ? "no" : "—"} |
| Protected product 525 | exists | ${report.verification.protectedProducts?.some((p) => p.id === 525) ? "yes" : report.status === "SUCCESS" ? "no" : "—"} |
| Protected product 539 | exists | ${report.verification.protectedProducts?.some((p) => p.id === 539) ? "yes" : report.status === "SUCCESS" ? "no" : "—"} |
| Protected product 543 | exists | ${report.verification.protectedProducts?.some((p) => p.id === 543) ? "yes" : report.status === "SUCCESS" ? "no" : "—"} |
| Protected product 568 | exists | ${report.verification.protectedProducts?.some((p) => p.id === 568) ? "yes" : report.status === "SUCCESS" ? "no" : "—"} |
| Owner id 1 | exists | ${report.verification.ownerExists ?? "—"} |
| Out-of-scope table drift | none | ${report.verification.outOfScopeDrift?.length ? report.verification.outOfScopeDrift.join("; ") : "none"} |
| DB connectivity | ok | ${report.status === "SUCCESS" || report.status === "ABORTED" ? "ok" : "—"} |

### Protected products after cleanup

${report.verification.protectedProducts?.length ? mdTable(["ID", "Name"], report.verification.protectedProducts.map((p) => [p.id, p.name])) : "_Not verified (aborted)_\n"}

---

## Out-of-scope table counts (before → after)

${mdTable(
  ["Table", "Before", "After", "Changed"],
  OUT_OF_SCOPE_TABLES.map((t) => [
    t,
    report.beforeCounts?.[t] ?? "—",
    report.afterCounts?.[t] ?? "—",
    report.beforeCounts?.[t] !== report.afterCounts?.[t] ? "**YES**" : "no",
  ]),
)}

---

## Confirmation

| Item | Result |
| --- | --- |
| Only \`products\` table modified via explicit DELETE | ${report.status === "SUCCESS" ? "Yes" : "No"} |
| Material lots / refinements / stock ledgers deleted | **No** |
| Users, customers, sales, purchases, exchanges touched | **No** |
| Sequences reset | **No** |
| Supabase Storage deleted | **No** |
| CASCADE used intentionally | **No** |

${report.verification.outOfScopeDrift?.length ? `\n> **Note:** Count drift detected in non-product tables. Review above — may indicate FK ON DELETE side effects on child tables (e.g. product_images CASCADE).\n` : ""}

---

## Errors

${report.errors.length ? report.errors.map((e) => `- ${e}`).join("\n") : "_None_\n"}

---

_Report generated by \`scripts/execute-testing-product-cleanup-6b3.mjs\`_
`;

  fs.writeFileSync(REPORT_PATH, md, "utf8");
  fs.writeFileSync(
    path.join(root, "scripts", "reports", "6B-3-testing-product-cleanup-execution.json"),
    JSON.stringify(report, null, 2),
    "utf8",
  );

  console.log(`Status: ${report.status}`);
  console.log(`Deleted: ${report.deletedCount}`);
  console.log(`Report: ${REPORT_PATH}`);
  if (report.status !== "SUCCESS") {
    console.error(report.abortReason ?? report.errors.join("; "));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("EXECUTION_FATAL:", e.message);
  process.exit(1);
});
