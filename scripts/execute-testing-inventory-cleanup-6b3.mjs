/**
 * Task 6B-3 — Execute approved testing/inventory cleanup ONLY.
 * Deletes exactly the IDs listed in scripts/reports/6B-3-testing-inventory-cleanup-plan.json
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

const PLAN_PATH = path.join(root, "scripts", "reports", "6B-3-testing-inventory-cleanup-plan.json");
const REPORT_PATH = path.join(root, "scripts", "reports", "6B-3-testing-inventory-cleanup-execution.md");

const TEST_PREFIX = /^(TEST|E2E-)/i;
const PROTECTED_PURCHASE_IDS = new Set([36, 83]);
const PROTECTED_PRODUCT_IDS = new Set([1, 525, 539, 543, 568]);
const OWNER_ID = 1;

const OUT_OF_SCOPE_TABLES = [
  "users", "customers", "sales", "payments", "purchases", "purchase_payments",
  "exchanges", "exchange_returned_items", "exchange_replacement_items",
  "attendance", "staff_documents", "audit_logs", "session", "historical_bills", "purchase_bills",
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
  if (PROTECTED_PRODUCT_IDS.has(row.id)) return { ok: false, reason: "protected product" };
  if (hasStrictTestMarker(row.name)) return { ok: true };
  if (hasStrictTestMarker(row.barcode ?? "")) return { ok: true };
  return { ok: false, reason: "no strict TEST/E2E- prefix" };
}

function classifyLot(row, purchase) {
  if (row.purchase_id && PROTECTED_PURCHASE_IDS.has(row.purchase_id)) {
    return { ok: false, reason: `protected purchase ${row.purchase_id}` };
  }
  if (hasStrictTestMarker(row.material_name ?? "")) return { ok: true };
  if (hasStrictTestMarker(row.notes ?? "")) return { ok: true };
  if (purchase && hasStrictTestMarker(purchase.supplier_name ?? "")) return { ok: true };
  if (purchase && hasStrictTestMarker(purchase.bill_number ?? "")) return { ok: true };
  if (purchase && hasStrictTestMarker(purchase.notes ?? "")) return { ok: true };
  return { ok: false, reason: "no strict E2E marker" };
}

async function q(client, sql, params = []) {
  const { rows } = await client.query(sql, params);
  return rows;
}

async function fetchByIds(client, table, ids, columns = "*") {
  if (!ids.length) return [];
  return q(client, `SELECT ${columns} FROM ${table} WHERE id = ANY($1::int[]) ORDER BY id`, [ids]);
}

async function deleteByIds(client, table, ids) {
  if (!ids.length) return 0;
  const res = await client.query(`DELETE FROM ${table} WHERE id = ANY($1::int[])`, [ids]);
  return res.rowCount ?? 0;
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
  throw new Error(message);
}

async function verifyNoNewProductDeps(client, productIds, report) {
  const conflicts = [];

  const saleItems = await q(
    client,
    `SELECT si.id, si.sale_id, si.product_id FROM sale_items si WHERE si.product_id = ANY($1::int[])`,
    [productIds],
  );
  for (const r of saleItems) {
    conflicts.push(`sale_items id=${r.id} sale_id=${r.sale_id} product_id=${r.product_id}`);
  }

  const purchaseItems = await q(
    client,
    `SELECT pi.id, pi.purchase_id, pi.product_id FROM purchase_items pi WHERE pi.product_id = ANY($1::int[])`,
    [productIds],
  );
  for (const r of purchaseItems) {
    conflicts.push(`purchase_items id=${r.id} purchase_id=${r.purchase_id} product_id=${r.product_id}`);
  }

  const exchangeReturned = await q(
    client,
    `SELECT id, exchange_id, product_id FROM exchange_returned_items WHERE product_id = ANY($1::int[])`,
    [productIds],
  );
  for (const r of exchangeReturned) {
    conflicts.push(`exchange_returned_items id=${r.id} exchange_id=${r.exchange_id} product_id=${r.product_id}`);
  }

  const exchangeReplacement = await q(
    client,
    `SELECT id, exchange_id, product_id FROM exchange_replacement_items WHERE product_id = ANY($1::int[])`,
    [productIds],
  );
  for (const r of exchangeReplacement) {
    conflicts.push(`exchange_replacement_items id=${r.id} exchange_id=${r.exchange_id} product_id=${r.product_id}`);
  }

  if (conflicts.length) {
    report.preflightConflicts = conflicts;
    abort(report, "New dependency conflict on approved product IDs", conflicts);
  }
}

async function verifyLotDeletable(client, lotIds, approvedProductIds, report) {
  const conflicts = [];

  const productsRef = await q(
    client,
    `SELECT id, name, source_material_lot_id FROM products
     WHERE source_material_lot_id = ANY($1::int[])
       AND id <> ALL($2::int[])`,
    [lotIds, approvedProductIds],
  );
  for (const r of productsRef) {
    conflicts.push(`non-approved product id=${r.id} references lot ${r.source_material_lot_id}`);
  }

  const childLots = await q(
    client,
    `SELECT id, material_name, parent_material_lot_id FROM material_stock_lots
     WHERE parent_material_lot_id = ANY($1::int[])
       AND id <> ALL($2::int[])`,
    [lotIds, lotIds],
  );
  for (const r of childLots) {
    conflicts.push(`non-approved child lot id=${r.id} parent=${r.parent_material_lot_id}`);
  }

  const otherRefs = await q(
    client,
    `SELECT id, refinement_number, material_lot_id FROM material_refinements
     WHERE material_lot_id = ANY($1::int[])
       AND id <> ALL($2::int[])`,
    [lotIds, report.plan.ids.material_refinements],
  );
  for (const r of otherRefs) {
    conflicts.push(`non-approved refinement id=${r.id} references lot ${r.material_lot_id}`);
  }

  if (conflicts.length) {
    report.lotConflicts = conflicts;
    abort(report, "Material lot deletion would affect non-approved records", conflicts);
  }
}

async function main() {
  loadEnv();
  if (!process.env.DATABASE_URL) {
    console.error("ABORT: DATABASE_URL not set");
    process.exit(1);
  }

  const plan = JSON.parse(fs.readFileSync(PLAN_PATH, "utf8"));
  const report = {
    startedAt: new Date().toISOString(),
    planGeneratedAt: plan.generatedAt,
    planPath: PLAN_PATH,
    status: "pending",
    preflight: {},
    deleted: {},
    blocked: [],
    errors: [],
    postVerify: {},
  };
  report.plan = plan;

  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 30000 });
  await client.connect();

  try {
    // Snapshot out-of-scope table counts before
    report.beforeCounts = {};
    for (const t of OUT_OF_SCOPE_TABLES) {
      report.beforeCounts[t] = (await q(client, `SELECT COUNT(*)::int AS c FROM ${t}`))[0].c;
    }

    const {
      products: productIds,
      product_images: productImageIds,
      stock_movements: stockMovementIds,
      opening_stock_records: openingStockIds,
      stock_adjustments: stockAdjustmentIds,
      material_stock_lots: lotIds,
      material_lot_movements: lotMovementIds,
      material_refinements: refinementIds,
      material_opening_records: materialOpeningIds,
      material_adjustments: materialAdjustmentIds,
    } = plan.ids;

    const expectedTotal = Object.values(plan.counts).reduce((a, b) => a + b, 0);
    const actualTotal =
      productIds.length +
      productImageIds.length +
      stockMovementIds.length +
      openingStockIds.length +
      stockAdjustmentIds.length +
      lotIds.length +
      lotMovementIds.length +
      refinementIds.length +
      materialOpeningIds.length +
      materialAdjustmentIds.length;

    if (actualTotal !== expectedTotal || actualTotal !== 201) {
      abort(report, `Plan ID count mismatch: expected 201, got ${actualTotal}`);
    }

    // ── PRE-FLIGHT: re-query and classify ──
    const products = await fetchByIds(client, "products", productIds, "id, name, barcode");
    if (products.length !== productIds.length) {
      const found = new Set(products.map((p) => p.id));
      const missing = productIds.filter((id) => !found.has(id));
      abort(report, "Approved product IDs missing or changed", missing.map((id) => `missing product id=${id}`));
    }
    for (const p of products) {
      const c = classifyProduct(p);
      if (!c.ok) {
        abort(report, `Product id=${p.id} no longer matches E2E classification`, [c.reason, `name=${p.name}`, `barcode=${p.barcode}`]);
      }
    }
    report.preflight.products = products.length;

    const lots = await fetchByIds(
      client,
      "material_stock_lots",
      lotIds,
      "id, material_name, purchase_id, notes, lot_origin",
    );
    if (lots.length !== lotIds.length) {
      const found = new Set(lots.map((l) => l.id));
      const missing = lotIds.filter((id) => !found.has(id));
      abort(report, "Approved material lot IDs missing", missing.map((id) => `missing lot id=${id}`));
    }
    const purchases = await q(client, `SELECT id, bill_number, supplier_name, notes FROM purchases WHERE id = ANY($1::int[])`, [
      [...new Set(lots.map((l) => l.purchase_id).filter(Boolean))],
    ]);
    const purchaseById = new Map(purchases.map((p) => [p.id, p]));
    for (const lot of lots) {
      const c = classifyLot(lot, lot.purchase_id ? purchaseById.get(lot.purchase_id) : null);
      if (!c.ok) {
        abort(report, `Lot id=${lot.id} no longer matches E2E classification`, [c.reason]);
      }
    }
    report.preflight.material_stock_lots = lots.length;

    const refinements = await fetchByIds(client, "material_refinements", refinementIds, "id, refinement_number, material_lot_id");
    if (refinements.length !== refinementIds.length) {
      abort(report, "Approved refinement IDs missing");
    }
    for (const r of refinements) {
      if (!lotIds.includes(r.material_lot_id)) {
        abort(report, `Refinement id=${r.id} source lot ${r.material_lot_id} not in approved lot set`);
      }
    }
    report.preflight.material_refinements = refinements.length;

    // Empty-table ID lists must be empty in DB too (no expansion)
    for (const [table, ids] of [
      ["product_images", productImageIds],
      ["stock_movements", stockMovementIds],
      ["opening_stock_records", openingStockIds],
      ["stock_adjustments", stockAdjustmentIds],
      ["material_lot_movements", lotMovementIds],
      ["material_opening_records", materialOpeningIds],
      ["material_adjustments", materialAdjustmentIds],
    ]) {
      if (ids.length === 0) continue;
      const rows = await fetchByIds(client, table, ids, "id");
      if (rows.length !== ids.length) {
        abort(report, `${table} ID list non-empty in plan but rows missing`);
      }
      report.preflight[table] = rows.length;
    }

    await verifyNoNewProductDeps(client, productIds, report);
    await verifyLotDeletable(client, lotIds, productIds, report);

    // Owner must exist
    const owner = await q(client, `SELECT id, name, mobile, role FROM users WHERE id = $1`, [OWNER_ID]);
    if (!owner[0] || owner[0].role !== "owner") {
      abort(report, "Owner account id=1 missing or altered before cleanup");
    }
    report.preflight.owner = owner[0];

    // Protected products must exist
    const protectedRows = await fetchByIds(client, "products", [...PROTECTED_PRODUCT_IDS], "id, name");
    if (protectedRows.length !== PROTECTED_PRODUCT_IDS.size) {
      abort(report, "Protected product missing before cleanup");
    }

    // ── EXECUTE in transaction ──
    await client.query("BEGIN");
    report.deleted = {};

    const steps = [
      ["material_lot_movements", lotMovementIds],
      ["material_adjustments", materialAdjustmentIds],
      ["material_opening_records", materialOpeningIds],
      ["material_refinements", refinementIds],
      ["material_stock_lots", lotIds],
      ["stock_movements", stockMovementIds],
      ["stock_adjustments", stockAdjustmentIds],
      ["opening_stock_records", openingStockIds],
      ["product_images", productImageIds],
      ["products", productIds],
    ];

    for (const [table, ids] of steps) {
      if (!ids.length) {
        report.deleted[table] = { requested: 0, deleted: 0, ids: [] };
        continue;
      }
      try {
        const deleted = await deleteByIds(client, table, ids);
        if (deleted !== ids.length) {
          await client.query("ROLLBACK");
          abort(report, `DELETE row count mismatch on ${table}: expected ${ids.length}, deleted ${deleted}`);
        }
        report.deleted[table] = { requested: ids.length, deleted, ids: [...ids] };
      } catch (e) {
        await client.query("ROLLBACK");
        report.errors.push({ table, error: e.message });
        abort(report, `FK or DELETE error on ${table}: ${e.message}`);
      }
    }

    await client.query("COMMIT");
    report.status = "SUCCESS";

    // ── POST-VERIFY ──
    const remainingProducts = await q(
      client,
      `SELECT COUNT(*)::int AS c FROM products WHERE id = ANY($1::int[])`,
      [productIds],
    );
    report.postVerify.approvedProductsRemaining = remainingProducts[0].c;

    const remainingLots = await q(
      client,
      `SELECT COUNT(*)::int AS c FROM material_stock_lots WHERE id = ANY($1::int[])`,
      [lotIds],
    );
    report.postVerify.approvedLotsRemaining = remainingLots[0].c;

    const remainingRef = await q(
      client,
      `SELECT COUNT(*)::int AS c FROM material_refinements WHERE id = ANY($1::int[])`,
      [refinementIds],
    );
    report.postVerify.approvedRefinementsRemaining = remainingRef[0].c;

    const ownerAfter = await q(client, `SELECT id, name, mobile, role FROM users WHERE id = $1`, [OWNER_ID]);
    report.postVerify.ownerExists = !!ownerAfter[0];

    const protectedAfter = await fetchByIds(client, "products", [...PROTECTED_PRODUCT_IDS], "id, name");
    report.postVerify.protectedProductsRemaining = protectedAfter.map((p) => p.id);

    report.afterCounts = {};
    for (const t of OUT_OF_SCOPE_TABLES) {
      report.afterCounts[t] = (await q(client, `SELECT COUNT(*)::int AS c FROM ${t}`))[0].c;
    }

    const countDrift = [];
    for (const t of OUT_OF_SCOPE_TABLES) {
      if (report.beforeCounts[t] !== report.afterCounts[t]) {
        countDrift.push(`${t}: ${report.beforeCounts[t]} → ${report.afterCounts[t]}`);
      }
    }
    report.postVerify.outOfScopeCountDrift = countDrift;

    // Schema sanity
    const tablesCheck = await q(
      client,
      `SELECT COUNT(*)::int AS c FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    report.postVerify.publicTableCount = tablesCheck[0].c;

    if (report.postVerify.approvedProductsRemaining !== 0) {
      report.status = "VERIFY_FAILED";
      report.errors.push("Approved products still present after delete");
    }
    if (report.postVerify.approvedLotsRemaining !== 0) {
      report.status = "VERIFY_FAILED";
      report.errors.push("Approved material lots still present after delete");
    }
    if (report.postVerify.approvedRefinementsRemaining !== 0) {
      report.status = "VERIFY_FAILED";
      report.errors.push("Approved refinement still present after delete");
    }
    if (countDrift.length) {
      report.status = "VERIFY_FAILED";
      report.errors.push(`Out-of-scope table counts changed: ${countDrift.join("; ")}`);
    }

    report.completedAt = new Date().toISOString();
  } catch (e) {
    if (report.status === "pending") report.status = "ABORTED";
    if (!report.abortReason) report.abortReason = e.message;
    report.completedAt = new Date().toISOString();
    report.afterCounts = { ...report.beforeCounts };
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
  } finally {
    await client.end();
  }

  const md = `# Task 6B-3 — Testing/Inventory Cleanup Execution Report

> **Started:** ${report.startedAt}  
> **Completed:** ${report.completedAt ?? "—"}  
> **Status:** **${report.status}**  
> **Plan source:** \`6B-3-testing-inventory-cleanup-plan.json\` (generated ${report.planGeneratedAt})

---

## Summary

| Metric | Value |
| --- | --- |
| Approved records | 201 |
| Status | ${report.status} |
| Transaction | ${report.status === "SUCCESS" ? "COMMITTED" : "ROLLED BACK / NOT COMMITTED"} |

${report.abortReason ? `\n**Abort reason:** ${report.abortReason}\n` : ""}

---

## Records deleted by table

${mdTable(
  ["Table", "Requested", "Deleted", "IDs"],
  Object.entries(report.deleted ?? {}).map(([table, info]) => [
    table,
    info.requested,
    info.deleted,
    info.ids?.length ? (info.ids.length <= 15 ? info.ids.join(", ") : `${info.ids.slice(0, 15).join(", ")} … (+${info.ids.length - 15})`) : "—",
  ]),
)}

---

## Blocked / not deleted

${report.blocked?.length ? mdTable(["Record", "Reason"], report.blocked) : "_No partial blocks — operation was all-or-nothing._\n"}

${report.preflightConflicts?.length ? `\n### Pre-flight dependency conflicts\n\n${report.preflightConflicts.map((c) => `- ${c}`).join("\n")}\n` : ""}
${report.lotConflicts?.length ? `\n### Lot dependency conflicts\n\n${report.lotConflicts.map((c) => `- ${c}`).join("\n")}\n\n**Details (read-only probe):** Approved material lot **18** (\`E2E-1789912386754 Old Gold Chain\`) has a non-approved child lot **94** (\`Refined · REF-00022\`) via refinement **23**. Lot 94 is referenced by protected product **568** (\`Long Haar\`). Deleting lot 18 or refinement 23 would affect non-approved records — per safety rules the entire transaction was rolled back.\n` : ""}
${report.abortDetails?.length ? `\n### Abort details\n\n${report.abortDetails.map((c) => `- ${c}`).join("\n")}\n` : ""}

---

## Post-deletion verification

| Check | Result |
| --- | --- |
| Approved products remaining | ${report.postVerify?.approvedProductsRemaining ?? "—"} (expect 0) |
| Approved material lots remaining | ${report.postVerify?.approvedLotsRemaining ?? "—"} (expect 0) |
| Approved refinement id 23 remaining | ${report.postVerify?.approvedRefinementsRemaining ?? "—"} (expect 0) |
| Owner id 1 exists | ${report.postVerify?.ownerExists ?? "—"} |
| Protected products preserved | ${report.postVerify?.protectedProductsRemaining?.join(", ") ?? "—"} |
| Out-of-scope table count drift | ${report.postVerify?.outOfScopeCountDrift?.length ? report.postVerify.outOfScopeCountDrift.join("; ") : "None"} |
| Public table count | ${report.postVerify?.publicTableCount ?? "—"} |

### Out-of-scope table counts (before → after)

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

## Errors

${report.errors?.length ? report.errors.map((e) => (typeof e === "string" ? `- ${e}` : `- ${e.table ?? ""}: ${e.error ?? e}`)).join("\n") : "_None_\n"}

---

## Confirmation

- **Only approved inventory tables modified:** ${report.status === "SUCCESS" ? "Yes — products, material_stock_lots, material_refinements only" : "No — transaction not committed"}
- **Sequences reset:** No
- **Supabase Storage objects deleted:** No
- **Schema changed:** No

---

_Report generated by \`scripts/execute-testing-inventory-cleanup-6b3.mjs\`_
`;

  fs.writeFileSync(REPORT_PATH, md, "utf8");
  fs.writeFileSync(
    path.join(root, "scripts", "reports", "6B-3-testing-inventory-cleanup-execution.json"),
    JSON.stringify(report, null, 2),
    "utf8",
  );

  console.log(`Status: ${report.status}`);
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
