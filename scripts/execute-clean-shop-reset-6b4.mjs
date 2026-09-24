/**
 * Task 6B-4 — Execute approved clean shop reset. Deletes exact IDs from plan JSON only.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

const PLAN_PATH = path.join(root, "scripts", "reports", "6B-4-clean-shop-reset-plan.json");
const REPORT_PATH = path.join(root, "scripts", "reports", "6B-4-clean-shop-reset-execution.md");

const OWNER_ID = 1;
const OWNER_MOBILE = "8306409871";
const TEST_PREFIX = /^(TEST|E2E-)/i;
const E2E_MOBILE_PREFIX = /^(9999|8888|7777|7666|7555|7544|7533|7522|7511|75|76|77|88|99)/;
const DOC_SEED_MOBILES = ["9876543210", "9876543211", "9876543212", "9876543213"];
const ACTIVE_SALE_STATUSES = ["pending", "partial", "completed"];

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

async function q(client, sql, params = []) {
  const { rows } = await client.query(sql, params);
  return rows;
}

function hasTestMarker(v) {
  return typeof v === "string" && TEST_PREFIX.test(v.trim());
}

function classifyUser(row) {
  if (row.id === OWNER_ID || row.mobile === OWNER_MOBILE) return "preserve_owner";
  if (hasTestMarker(row.name) || E2E_MOBILE_PREFIX.test(row.mobile ?? "")) return "test_e2e";
  if (DOC_SEED_MOBILES.includes(row.mobile)) return "test_demo";
  return "needs_review";
}

function classifyCustomer(row) {
  if (hasTestMarker(row.name) || E2E_MOBILE_PREFIX.test(row.mobile ?? "")) return "test_e2e";
  if (row.name === "Test Curstomer" || row.mobile === "9999999999") return "test_demo";
  return "needs_review";
}

function classifyProduct(row) {
  if (hasTestMarker(row.name) || hasTestMarker(row.barcode ?? "")) return "test_e2e";
  if (row.id === 1) return "test_demo";
  if (row.source_material_lot_id || row.source_refinement_id) return "test_demo";
  return "needs_review";
}

function classifyPurchase(row) {
  const fields = [row.supplier_name, row.bill_number, row.notes, row.document_url].filter(Boolean);
  if (fields.some((f) => hasTestMarker(String(f)) || String(f).includes("verify-doc"))) return "test_e2e";
  return "test_demo_confirmed";
}

function mdTable(headers, rows) {
  if (!rows.length) return "_None_\n";
  const esc = (v) => String(v ?? "").replace(/\|/g, "\\|");
  const line = (arr) => `| ${arr.map(esc).join(" | ")} |`;
  return [line(headers), line(headers.map(() => "---")), ...rows.map((r) => line(r))].join("\n") + "\n";
}

function abort(report, msg, details = []) {
  report.status = "ABORTED";
  report.abortReason = msg;
  report.abortDetails = details;
  throw new Error(msg);
}

async function verifyIdsExist(client, table, ids, report) {
  if (!ids.length) return;
  const rows = await q(client, `SELECT id FROM ${table} WHERE id = ANY($1::int[])`, [ids]);
  if (rows.length !== ids.length) {
    const found = new Set(rows.map((r) => r.id));
    const missing = ids.filter((id) => !found.has(id));
    abort(report, `${table}: approved IDs missing`, missing.map((id) => `${table} id=${id}`));
  }
}

async function deleteByIds(client, table, ids) {
  if (!ids.length) return 0;
  const res = await client.query(`DELETE FROM ${table} WHERE id = ANY($1::int[])`, [ids]);
  return res.rowCount ?? 0;
}

/** Delete material lots: children before parents; tolerate already-absent approved IDs. */
async function deleteMaterialLotsOrdered(client, lotIds, report) {
  if (!lotIds.length) return { deleted: 0, alreadyAbsent: 0 };
  const rows = await q(
    client,
    `SELECT id, parent_material_lot_id FROM material_stock_lots WHERE id = ANY($1::int[])`,
    [lotIds],
  );
  const existing = new Set(rows.map((r) => r.id));
  const alreadyAbsent = lotIds.filter((id) => !existing.has(id)).length;
  let remaining = new Set([...existing]);
  let total = 0;
  while (remaining.size) {
    const deletable = [...remaining].filter((id) => {
      const row = rows.find((r) => r.id === id);
      const parent = row?.parent_material_lot_id;
      return !parent || !remaining.has(parent);
    });
    if (!deletable.length) {
      abort(report, "material_stock_lots: circular parent dependency in approved set");
    }
    const n = await deleteByIds(client, "material_stock_lots", deletable);
    if (n !== deletable.length) {
      abort(report, `material_stock_lots batch delete mismatch: expected ${deletable.length}, got ${n}`);
    }
    total += n;
    for (const id of deletable) remaining.delete(id);
  }
  if (total + alreadyAbsent !== lotIds.length) {
    abort(report, `material_stock_lots: expected ${lotIds.length} accounted, deleted ${total}, absent ${alreadyAbsent}`);
  }
  return { deleted: total, alreadyAbsent };
}

async function tableCount(client, table) {
  return (await q(client, `SELECT COUNT(*)::int AS c FROM ${table}`))[0].c;
}

async function dashboardMetrics(client) {
  const products = (await q(client, `SELECT COUNT(*)::int AS c FROM products`))[0].c;
  const customers = (await q(client, `SELECT COUNT(*)::int AS c FROM customers`))[0].c;
  const sales = (
    await q(client, `SELECT COUNT(*)::int AS c FROM sales WHERE status::text = ANY($1::text[])`, [ACTIVE_SALE_STATUSES])
  )[0].c;
  const pending = await q(
    client,
    `SELECT COALESCE(SUM(remaining_amount::numeric),0)::float AS t FROM sales WHERE status::text IN ('pending','partial')`,
  );
  const revenue = await q(
    client,
    `SELECT COALESCE(SUM(total_amount::numeric),0)::float AS t FROM sales WHERE status::text = ANY($1::text[])`,
    [ACTIVE_SALE_STATUSES],
  );
  return {
    totalProducts: products,
    totalCustomers: customers,
    totalSales: sales,
    pendingAmount: pending[0].t,
    totalRevenue: revenue[0].t,
  };
}

async function main() {
  loadEnv();
  if (!process.env.DATABASE_URL) {
    console.error("ABORT: DATABASE_URL not set");
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(PLAN_PATH, "utf8"));
  const del = raw.plan.delete;
  const report = {
    startedAt: new Date().toISOString(),
    planPath: PLAN_PATH,
    status: "pending",
    deleted: {},
    blocked: [],
    beforeCounts: {},
    afterCounts: {},
    errors: [],
  };

  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 60000 });
  await client.connect();

  const countTables = [
    "users", "customers", "products", "sales", "sale_items", "payments",
    "purchases", "purchase_items", "purchase_payments", "exchanges",
    "exchange_returned_items", "exchange_replacement_items",
    "material_stock_lots", "material_refinements", "material_lot_movements",
    "stock_movements", "opening_stock_records", "stock_adjustments",
    "material_opening_records", "material_adjustments",
    "historical_bills", "purchase_bills", "product_images",
    "attendance", "staff_documents", "audit_logs", "session",
  ];

  try {
    for (const t of countTables) {
      report.beforeCounts[t] = await tableCount(client, t);
    }
    report.beforeDashboard = await dashboardMetrics(client);

    const owner = await q(client, `SELECT id, name, mobile, role FROM users WHERE id = $1`, [OWNER_ID]);
    if (!owner[0] || owner[0].role !== "owner" || owner[0].mobile !== OWNER_MOBILE) {
      abort(report, "Owner id=1 missing or altered");
    }
    report.preflightOwner = owner[0];

    if (del.users.includes(OWNER_ID)) {
      abort(report, "Approved user delete list includes Owner id 1");
    }

    // Verify existence + classification for keyed entities
    const customers = await q(client, `SELECT id, name, mobile FROM customers WHERE id = ANY($1::int[])`, [del.customers]);
    await verifyIdsExist(client, "customers", del.customers, report);
    for (const c of customers) {
      const cls = classifyCustomer(c);
      if (cls === "needs_review") abort(report, `Customer ${c.id} no longer matches approved classification`);
    }

    const products = await q(
      client,
      `SELECT id, name, barcode, source_material_lot_id, source_refinement_id FROM products WHERE id = ANY($1::int[])`,
      [del.products],
    );
    await verifyIdsExist(client, "products", del.products, report);
    for (const p of products) {
      if (classifyProduct(p) === "needs_review") abort(report, `Product ${p.id} no longer matches approved classification`);
    }

    const users = await q(client, `SELECT id, name, mobile, role FROM users WHERE id = ANY($1::int[])`, [del.users]);
    await verifyIdsExist(client, "users", del.users, report);
    for (const u of users) {
      if (classifyUser(u) === "needs_review") abort(report, `User ${u.id} no longer matches approved classification`);
    }

    const purchases = await q(
      client,
      `SELECT id, supplier_name, bill_number, notes, document_url FROM purchases WHERE id = ANY($1::int[])`,
      [del.purchases],
    );
    await verifyIdsExist(client, "purchases", del.purchases, report);
    for (const p of purchases) {
      if (classifyPurchase(p) === "needs_review") abort(report, `Purchase ${p.id} no longer matches approved classification`);
    }

    // Verify all ID-list tables
    for (const [table, ids] of Object.entries(del)) {
      if (table === "session" || table === "users") continue;
      if (!Array.isArray(ids) || !ids.length) continue;
      await verifyIdsExist(client, table, ids, report);
    }

    // No records outside approved sets referencing approved deletes in blocking way
    const extraUsers = await q(client, `SELECT id FROM users WHERE id <> $1 AND id <> ALL($2::int[])`, [OWNER_ID, del.users]);
    if (extraUsers.length) {
      report.unplannedUsers = extraUsers.map((r) => r.id);
    }

    const tableCountBefore = await q(
      client,
      `SELECT COUNT(*)::int AS c FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'`,
    );
    report.schemaTableCountBefore = tableCountBefore[0].c;

    await client.query("BEGIN");

    // FK-safe order (approved IDs unchanged):
    // refinements & lots before purchases; products before remaining lots
    const steps = [
      ["exchange_returned_items", del.exchange_returned_items],
      ["exchange_replacement_items", del.exchange_replacement_items],
      ["payments", del.payments],
      ["sale_items", del.sale_items],
      ["exchanges", del.exchanges],
      ["sales", del.sales],
      ["material_lot_movements", del.material_lot_movements],
      ["material_adjustments", del.material_adjustments],
      ["material_opening_records", del.material_opening_records],
      ["material_refinements", del.material_refinements],
      ["stock_movements", del.stock_movements],
      ["stock_adjustments", del.stock_adjustments],
      ["opening_stock_records", del.opening_stock_records],
      ["product_images", del.product_images],
      ["purchase_payments", del.purchase_payments],
      ["purchase_items", del.purchase_items],
      ["products", del.products],
    ];

    for (const [table, ids] of steps) {
      const n = await deleteByIds(client, table, ids);
      if (n !== ids.length) {
        await client.query("ROLLBACK");
        abort(report, `${table}: expected delete ${ids.length}, got ${n}`);
      }
      report.deleted[table] = n;
    }

    const lotsResult = await deleteMaterialLotsOrdered(client, del.material_stock_lots, report);
    report.deleted.material_stock_lots = lotsResult.deleted;
    if (lotsResult.alreadyAbsent) {
      report.notes = report.notes ?? [];
      report.notes.push(`${lotsResult.alreadyAbsent} material_stock_lots already absent before explicit delete`);
    }

    for (const [table, ids] of [["purchases", del.purchases]]) {
      const n = await deleteByIds(client, table, ids);
      if (n !== ids.length) {
        await client.query("ROLLBACK");
        abort(report, `${table}: expected delete ${ids.length}, got ${n}`);
      }
      report.deleted[table] = n;
    }

    for (const [table, ids] of [
      ["historical_bills", del.historical_bills],
      ["purchase_bills", del.purchase_bills],
      ["staff_documents", del.staff_documents],
      ["attendance", del.attendance],
    ]) {
      const n = await deleteByIds(client, table, ids);
      if (n !== ids.length) {
        await client.query("ROLLBACK");
        abort(report, `${table}: expected delete ${ids.length}, got ${n}`);
      }
      report.deleted[table] = n;
    }

    const customersDel = await deleteByIds(client, "customers", del.customers);
    if (customersDel !== del.customers.length) {
      await client.query("ROLLBACK");
      abort(report, `customers: expected delete ${del.customers.length}, got ${customersDel}`);
    }
    report.deleted.customers = customersDel;

    const usersDel = await client.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [del.users]);
    if ((usersDel.rowCount ?? 0) !== del.users.length) {
      await client.query("ROLLBACK");
      abort(report, `users: expected delete ${del.users.length}, got ${usersDel.rowCount}`);
    }
    report.deleted.users = usersDel.rowCount;

    const auditDel = await deleteByIds(client, "audit_logs", del.audit_logs);
    if (auditDel !== del.audit_logs.length) {
      await client.query("ROLLBACK");
      abort(report, `audit_logs: expected delete ${del.audit_logs.length}, got ${auditDel}`);
    }
    report.deleted.audit_logs = auditDel;

    const sessionDel = await client.query(`DELETE FROM session`);
    report.deleted.session = sessionDel.rowCount ?? 0;
    if (report.deleted.session !== report.beforeCounts.session) {
      await client.query("ROLLBACK");
      abort(report, `session: expected delete ${report.beforeCounts.session}, got ${report.deleted.session}`);
    }

    await client.query("COMMIT");
    report.status = "SUCCESS";

    // Post-verify counts
    for (const t of countTables) {
      report.afterCounts[t] = await tableCount(client, t);
    }
    report.afterDashboard = await dashboardMetrics(client);

    const ownerAfter = await q(client, `SELECT id, name, role FROM users WHERE id = $1`, [OWNER_ID]);
    report.verification = {
      ownerExists: !!ownerAfter[0],
      usersRemaining: report.afterCounts.users,
      onlyOwner: report.afterCounts.users === 1 && ownerAfter[0]?.id === OWNER_ID,
    };

    const tableCountAfter = await q(
      client,
      `SELECT COUNT(*)::int AS c FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'`,
    );
    report.schemaTableCountAfter = tableCountAfter[0].c;

    await q(client, "SELECT 1");

    const expectedZero = [
      "customers", "products", "sales", "sale_items", "payments", "purchases", "purchase_items",
      "purchase_payments", "exchanges", "exchange_returned_items", "exchange_replacement_items",
      "material_stock_lots", "material_refinements", "material_lot_movements", "stock_movements",
      "opening_stock_records", "stock_adjustments", "material_opening_records", "material_adjustments",
      "attendance", "staff_documents", "audit_logs", "session", "product_images", "purchase_bills",
    ];
    report.verification.zeroChecks = {};
    for (const t of expectedZero) {
      report.verification.zeroChecks[t] = report.afterCounts[t];
      if (report.afterCounts[t] !== 0) {
        report.status = "VERIFY_FAILED";
        report.errors.push(`${t}: expected 0, got ${report.afterCounts[t]}`);
      }
    }
    if (report.afterCounts.historical_bills !== 0) {
      report.status = "VERIFY_FAILED";
      report.errors.push(`historical_bills: expected 0 per dashboard goal, got ${report.afterCounts.historical_bills} (plan only approved ${del.historical_bills.length} ids)`);
    }
    if (report.afterDashboard.totalProducts !== 0) report.errors.push("Dashboard products != 0");
    if (report.afterDashboard.totalCustomers !== 0) report.errors.push("Dashboard customers != 0");
    if (report.afterDashboard.totalSales !== 0) report.errors.push("Dashboard sales != 0");
    if (report.afterDashboard.pendingAmount !== 0) report.errors.push("Dashboard pending != 0");
    if (report.schemaTableCountBefore !== report.schemaTableCountAfter) {
      report.errors.push("Schema table count changed");
    }

    report.completedAt = new Date().toISOString();
  } catch (e) {
    if (report.status === "pending") report.status = "ABORTED";
    if (!report.abortReason) {
      report.abortReason = e.message;
      report.errors.push(e.message);
    }
    report.completedAt = new Date().toISOString();
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    if (!report.afterCounts || !Object.keys(report.afterCounts).length) {
      report.afterCounts = { ...report.beforeCounts };
    }
  } finally {
    await client.end();
  }

  const md = `# Task 6B-4 — Clean Shop Reset Execution Report

> **Started:** ${report.startedAt}  
> **Completed:** ${report.completedAt ?? "—"}  
> **Status:** **${report.status}**  
> **Plan:** \`6B-4-clean-shop-reset-plan.json\`

---

## Summary

| Metric | Value |
| --- | --- |
| Transaction | ${report.status === "SUCCESS" ? "**COMMITTED**" : "**ROLLED BACK**"} |
| Total rows deleted | ${Object.values(report.deleted).reduce((a, b) => a + (typeof b === "number" ? b : 0), 0)} |
| Owner preserved | ${report.verification?.ownerExists ?? report.preflightOwner ? "Yes (id 1)" : "—"} |

${report.abortReason ? `\n**Abort reason:** ${report.abortReason}\n` : ""}

---

## Deleted counts by table

${mdTable(
  ["Table", "Deleted", "Planned"],
  Object.keys(raw.plan.counts).map((t) => [t, report.deleted[t] ?? 0, raw.plan.counts[t]]),
)}

---

## Blocked records

${report.blocked.length ? report.blocked.join(", ") : "_None — all planned deletes executed or full abort._"}

${report.abortDetails?.length ? `\n**Abort details:**\n${report.abortDetails.map((d) => `- ${d}`).join("\n")}\n` : ""}

---

## Before / after counts

${mdTable(
  ["Table", "Before", "After"],
  countTables.map((t) => [t, report.beforeCounts[t] ?? "—", report.afterCounts[t] ?? "—"]),
)}

---

## Owner preservation

| Check | Result |
| --- | --- |
| Owner id 1 before | ${report.preflightOwner ? `${report.preflightOwner.name} (${report.preflightOwner.mobile})` : "—"} |
| Owner id 1 after | ${report.verification?.ownerExists ? "exists" : "—"} |
| Users remaining | ${report.afterCounts.users ?? "—"} (expect 1) |

---

## Schema / config / security

| Check | Result |
| --- | --- |
| Public table count before | ${report.schemaTableCountBefore ?? "—"} |
| Public table count after | ${report.schemaTableCountAfter ?? "—"} |
| Sequences reset | No |
| Supabase Storage modified | No |
| Schema modified | ${report.schemaTableCountBefore === report.schemaTableCountAfter ? "No" : "**YES — investigate**"} |

---

## Dashboard verification (\`/api/dashboard/summary\` logic)

| Metric | Before | After | Target |
| --- | --- | --- | --- |
| Products | ${report.beforeDashboard?.totalProducts ?? "—"} | ${report.afterDashboard?.totalProducts ?? "—"} | 0 |
| Customers | ${report.beforeDashboard?.totalCustomers ?? "—"} | ${report.afterDashboard?.totalCustomers ?? "—"} | 0 |
| Total Sales | ${report.beforeDashboard?.totalSales ?? "—"} | ${report.afterDashboard?.totalSales ?? "—"} | 0 |
| Pending amount | ₹${(report.beforeDashboard?.pendingAmount ?? 0).toLocaleString("en-IN")} | ₹${(report.afterDashboard?.pendingAmount ?? 0).toLocaleString("en-IN")} | ₹0 |
| Total Revenue | ₹${(report.beforeDashboard?.totalRevenue ?? 0).toLocaleString("en-IN")} | ₹${(report.afterDashboard?.totalRevenue ?? 0).toLocaleString("en-IN")} | ₹0 |

---

## Errors

${report.errors.length ? report.errors.map((e) => `- ${e}`).join("\n") : "_None_\n"}

---

## Confirmation

- **Only approved 6B-4 IDs deleted:** ${report.status === "SUCCESS" ? "Yes" : "No"}
- **Owner id 1 preserved:** ${report.verification?.onlyOwner ? "Yes" : report.status === "SUCCESS" ? "Check failed" : "N/A (aborted)"}
- **No CASCADE shortcut used:** Yes — explicit \`DELETE WHERE id = ANY(...)\`
- **No TRUNCATE / DROP / sequence reset:** Yes

---

_Report generated by \`scripts/execute-clean-shop-reset-6b4.mjs\`_
`;

  fs.writeFileSync(REPORT_PATH, md, "utf8");
  fs.writeFileSync(
    path.join(root, "scripts", "reports", "6B-4-clean-shop-reset-execution.json"),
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
  console.error("FATAL:", e.message);
  process.exit(1);
});
