/**
 * One-time DEV database cleanup for audited TEST/VERIFY data.
 *
 * Usage:
 *   node scripts/cleanup-test-data.mjs            # dry-run (default)
 *   node scripts/cleanup-test-data.mjs --dry-run  # dry-run
 *   node scripts/cleanup-test-data.mjs --apply    # execute deletions in a transaction
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

const OWNER_MOBILE = "8306409871";
const TEST_PREFIX = /^(TEST|E2E-)/;

const APPROVED = {
  saleIds: [2, 4, 6, 8, 10, 12],
  historicalBillIds: [2, 3, 4, 5, 6, 7],
  purchaseIds: [3, 5, 6, 7, 8, 9],
  userIds: range(2, 46),
  customerIds: range(2, 15),
  productIds: range(2, 42),
};

const PROTECTED = {
  userId: 1,
  customerId: 1,
  productId: 1,
  saleId: 1,
  attendanceId: 1,
};

function range(from, to) {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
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
}

function parseArgs(argv) {
  const apply = argv.includes("--apply");
  const dryRun = argv.includes("--dry-run") || !apply;
  if (apply && argv.includes("--dry-run")) {
    throw new Error("Use either --dry-run or --apply, not both.");
  }
  return { apply, dryRun };
}

function hasTestMarker(value) {
  return typeof value === "string" && TEST_PREFIX.test(value.trim());
}

function testMobile(mobile) {
  return typeof mobile === "string" && /^(9999|8888|7777|7666|7555|7544|7533|7522|7511|75|76)/.test(mobile);
}

function verifyUser(row) {
  if (!row) return { ok: true, skipped: true, reason: "not found" };
  if (row.id === PROTECTED.userId) {
    return { ok: false, reason: "protected owner account must not be deleted" };
  }
  if (row.role === "owner" || row.mobile === OWNER_MOBILE) {
    return { ok: false, reason: "operational owner account pattern" };
  }
  const signals = [
    hasTestMarker(row.name),
    testMobile(row.mobile),
    ["manager", "worker", "customer"].includes(row.role),
  ].filter(Boolean).length;
  if (signals < 2) {
    return { ok: false, reason: "does not match audited TEST/VERIFY user profile" };
  }
  return { ok: true };
}

function verifyCustomer(row) {
  if (!row) return { ok: true, skipped: true, reason: "not found" };
  if (row.id === PROTECTED.customerId) {
    return { ok: false, reason: "protected demo customer must not be deleted" };
  }
  const signals = [
    hasTestMarker(row.name),
    row.mobile !== OWNER_MOBILE,
    row.user_id == null || APPROVED.userIds.includes(row.user_id),
  ].filter(Boolean).length;
  if (!hasTestMarker(row.name)) {
    return { ok: false, reason: "customer name is not TEST/E2E-marked" };
  }
  if (signals < 2) {
    return { ok: false, reason: "does not match audited TEST/VERIFY customer profile" };
  }
  return { ok: true };
}

function verifyProduct(row) {
  if (!row) return { ok: true, skipped: true, reason: "not found" };
  if (row.id === PROTECTED.productId) {
    return { ok: false, reason: "protected demo product must not be deleted" };
  }
  const nameOk = hasTestMarker(row.name);
  const barcodeOk = hasTestMarker(row.barcode ?? "");
  if (!nameOk && !barcodeOk) {
    return { ok: false, reason: "product lacks TEST/E2E name or barcode markers" };
  }
  return { ok: true };
}

function verifySale(row) {
  if (!row) return { ok: true, skipped: true, reason: "not found" };
  if (row.id === PROTECTED.saleId) {
    return { ok: false, reason: "protected operational sale must not be deleted" };
  }
  if (row.customer_id === PROTECTED.customerId) {
    return { ok: false, reason: "sale linked to protected customer id 1" };
  }
  const notesOk = hasTestMarker(row.notes ?? "");
  const customerOk = APPROVED.customerIds.includes(row.customer_id);
  if (!notesOk || !customerOk) {
    return {
      ok: false,
      reason: `expected TEST/E2E notes and test customer 2-15 (got customer_id=${row.customer_id})`,
    };
  }
  return { ok: true };
}

function verifyPurchase(row) {
  if (!row) return { ok: true, skipped: true, reason: "not found" };
  const markers = [row.supplier_name, row.bill_number, row.notes, row.document_url]
    .filter(Boolean)
    .some((v) => hasTestMarker(String(v)) || String(v).includes("verify-doc"));
  if (!markers) {
    return { ok: false, reason: "purchase lacks audited TEST/VERIFY markers" };
  }
  return { ok: true };
}

function verifyHistoricalBill(row) {
  if (!row) return { ok: true, skipped: true, reason: "not found" };
  const importOk =
    typeof row.import_source === "string" &&
    APPROVED.saleIds.some((id) => row.import_source === `sale:${id}`);
  const customerOk = hasTestMarker(row.customer_name ?? "");
  if (!importOk || !customerOk) {
    return {
      ok: false,
      reason: `expected import_source sale:[${APPROVED.saleIds.join(",")}] and TEST customer name`,
    };
  }
  return { ok: true };
}

async function fetchByIds(client, table, ids, columns = "*") {
  if (ids.length === 0) return [];
  const res = await client.query(
    `SELECT ${columns} FROM ${table} WHERE id = ANY($1::int[]) ORDER BY id`,
    [ids],
  );
  return res.rows;
}

async function countWhere(client, table, column, ids) {
  if (ids.length === 0) return 0;
  const res = await client.query(
    `SELECT COUNT(*)::int AS n FROM ${table} WHERE ${column} = ANY($1::int[])`,
    [ids],
  );
  return res.rows[0].n;
}

function printRecord(label, row, extra = "") {
  if (!row) {
    console.log(`  - ${label}: MISSING`);
    return;
  }
  console.log(`  - ${label}: id=${row.id} ${extra}`.trim());
}

async function verifyProtectedRecords(client) {
  const failures = [];
  const owner = await client.query(
    "SELECT id, name, mobile, role FROM users WHERE id = $1",
    [PROTECTED.userId],
  );
  const ownerRow = owner.rows[0];
  if (!ownerRow || ownerRow.role !== "owner" || ownerRow.mobile !== OWNER_MOBILE) {
    failures.push("protected user id 1 (owner Viraj) missing or altered");
  }

  for (const [table, id, label] of [
    ["customers", PROTECTED.customerId, "customer id 1"],
    ["products", PROTECTED.productId, "product id 1"],
    ["sales", PROTECTED.saleId, "sale id 1"],
    ["attendance", PROTECTED.attendanceId, "attendance id 1"],
  ]) {
    const res = await client.query(`SELECT id FROM ${table} WHERE id = $1`, [id]);
    if (!res.rows[0]) failures.push(`protected ${label} missing`);
  }

  return failures;
}

async function checkForeignKeyDependencies(client) {
  const warnings = [];

  const outsideSales = await client.query(
    `SELECT COUNT(*)::int AS n FROM sales
     WHERE id <> ALL($1::int[]) AND customer_id = ANY($2::int[])`,
    [APPROVED.saleIds, APPROVED.customerIds],
  );
  if (outsideSales.rows[0].n > 0) {
    warnings.push(
      `${outsideSales.rows[0].n} sale(s) outside approved set still reference approved test customers`,
    );
  }

  const outsidePurchases = await client.query(
    `SELECT COUNT(*)::int AS n FROM purchase_items pi
     JOIN purchases p ON p.id = pi.purchase_id
     WHERE p.id <> ALL($1::int[]) AND pi.product_id = ANY($2::int[])`,
    [APPROVED.purchaseIds, APPROVED.productIds],
  );
  if (outsidePurchases.rows[0].n > 0) {
    warnings.push(
      `${outsidePurchases.rows[0].n} purchase_item(s) outside approved purchases reference approved test products`,
    );
  }

  const sessionCount = await client.query("SELECT COUNT(*)::int AS n FROM session");
  warnings.push(`session table rows (will not be modified): ${sessionCount.rows[0].n}`);

  return warnings;
}

function summarizeVerification(type, ids, rows, verifyFn, formatFn) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const failures = [];
  const found = [];
  const missing = [];

  for (const id of ids) {
    const row = byId.get(id);
    if (!row) {
      missing.push(id);
      continue;
    }
    const verdict = verifyFn(row);
    if (!verdict.ok) {
      failures.push({ id, reason: verdict.reason, row });
    } else {
      found.push({ id, row, detail: formatFn(row) });
    }
  }

  return { failures, found, missing };
}

async function printDryRunReport(client) {
  console.log("=== CLEANUP TEST DATA — DRY RUN ===");
  console.log("Mode: DRY-RUN (no database rows will be modified)\n");

  const protectedFailures = await verifyProtectedRecords(client);
  if (protectedFailures.length) {
    console.log("PROTECTED RECORD CHECK: FAIL");
    for (const f of protectedFailures) console.log(`  - ${f}`);
  } else {
    console.log("PROTECTED RECORD CHECK: PASS (owner/customer/product/sale/attendance id 1 present)\n");
  }

  const users = await fetchByIds(client, "users", APPROVED.userIds, "id, name, mobile, role");
  const customers = await fetchByIds(
    client,
    "customers",
    APPROVED.customerIds,
    "id, name, mobile, user_id",
  );
  const products = await fetchByIds(
    client,
    "products",
    APPROVED.productIds,
    "id, name, barcode, status",
  );
  const sales = await fetchByIds(
    client,
    "sales",
    APPROVED.saleIds,
    "id, customer_id, notes, total_amount, sale_date",
  );
  const purchases = await fetchByIds(
    client,
    "purchases",
    APPROVED.purchaseIds,
    "id, bill_number, supplier_name, notes, document_url",
  );
  const historicalBills = await fetchByIds(
    client,
    "historical_bills",
    APPROVED.historicalBillIds,
    "id, bill_number, customer_name, import_source",
  );

  const userSummary = summarizeVerification(
    "users",
    APPROVED.userIds,
    users,
    verifyUser,
    (r) => `name="${r.name}" mobile=${r.mobile} role=${r.role}`,
  );
  const customerSummary = summarizeVerification(
    "customers",
    APPROVED.customerIds,
    customers,
    verifyCustomer,
    (r) => `name="${r.name}" mobile=${r.mobile} user_id=${r.user_id ?? "null"}`,
  );
  const productSummary = summarizeVerification(
    "products",
    APPROVED.productIds,
    products,
    verifyProduct,
    (r) => `name="${r.name}" barcode=${r.barcode ?? "null"} status=${r.status}`,
  );
  const saleSummary = summarizeVerification(
    "sales",
    APPROVED.saleIds,
    sales,
    verifySale,
    (r) => `customer_id=${r.customer_id} notes="${r.notes ?? ""}" total=${r.total_amount}`,
  );
  const purchaseSummary = summarizeVerification(
    "purchases",
    APPROVED.purchaseIds,
    purchases,
    verifyPurchase,
    (r) => `bill="${r.bill_number}" supplier="${r.supplier_name}"`,
  );
  const billSummary = summarizeVerification(
    "historical_bills",
    APPROVED.historicalBillIds,
    historicalBills,
    verifyHistoricalBill,
    (r) => `bill="${r.bill_number}" import_source="${r.import_source}" customer="${r.customer_name}"`,
  );

  const allFailures = [
    ...userSummary.failures,
    ...customerSummary.failures,
    ...productSummary.failures,
    ...saleSummary.failures,
    ...purchaseSummary.failures,
    ...billSummary.failures,
  ];

  console.log("TARGET RECORD VERIFICATION");
  for (const section of [
    ["USERS", userSummary],
    ["CUSTOMERS", customerSummary],
    ["PRODUCTS", productSummary],
    ["SALES", saleSummary],
    ["PURCHASES", purchaseSummary],
    ["HISTORICAL_BILLS", billSummary],
  ]) {
    const [label, summary] = section;
    console.log(`\n${label} (approved ids: ${summary.found.length} found, ${summary.missing.length} missing)`);
    for (const item of summary.found) {
      console.log(`  ✓ id=${item.id} ${item.detail}`);
    }
    if (summary.missing.length) {
      console.log(`  missing ids: ${summary.missing.join(", ")}`);
    }
  }

  if (allFailures.length) {
    console.log("\nSAFETY CHECK: FAIL — aborting cleanup plan");
    for (const f of allFailures) {
      console.log(`  - ${f.id}: ${f.reason}`);
    }
    return { ok: false, allFailures };
  }

  console.log("\nSAFETY CHECK: PASS — all found target records match audited TEST/VERIFY profile");

  const paymentCount = await countWhere(client, "payments", "sale_id", APPROVED.saleIds);
  const saleItemCount = await countWhere(client, "sale_items", "sale_id", APPROVED.saleIds);
  const purchasePaymentCount = await countWhere(
    client,
    "purchase_payments",
    "purchase_id",
    APPROVED.purchaseIds,
  );
  const purchaseItemCount = await countWhere(
    client,
    "purchase_items",
    "purchase_id",
    APPROVED.purchaseIds,
  );
  const productImageCount = await client.query(
    "SELECT COUNT(*)::int AS n FROM product_images WHERE product_id = ANY($1::int[])",
    [APPROVED.productIds],
  );

  console.log("\nFK DEPENDENCY SUMMARY (approved sets only)");
  const fkWarnings = await checkForeignKeyDependencies(client);
  for (const w of fkWarnings) console.log(`  - ${w}`);

  console.log("\nPROPOSED DELETIONS (FK-safe order, explicit IDs only)");
  const steps = [
    ["payments", `sale_id IN (${APPROVED.saleIds.join(", ")})`, paymentCount],
    ["sale_items", `sale_id IN (${APPROVED.saleIds.join(", ")})`, saleItemCount],
    [
      "historical_bills",
      `id IN (${APPROVED.historicalBillIds.join(", ")})`,
      historicalBills.length,
    ],
    ["sales", `id IN (${APPROVED.saleIds.join(", ")})`, sales.length],
    [
      "purchase_payments",
      `purchase_id IN (${APPROVED.purchaseIds.join(", ")})`,
      purchasePaymentCount,
    ],
    [
      "purchase_items",
      `purchase_id IN (${APPROVED.purchaseIds.join(", ")})`,
      purchaseItemCount,
    ],
    ["purchases", `id IN (${APPROVED.purchaseIds.join(", ")})`, purchases.length],
    ["users", `id IN (${APPROVED.userIds.join(", ")})`, users.length],
    ["customers", `id IN (${APPROVED.customerIds.join(", ")})`, customers.length],
    ["products", `id IN (${APPROVED.productIds.join(", ")})`, products.length],
  ];

  let totalRows = 0;
  for (const [table, where, count] of steps) {
    totalRows += count;
    console.log(`  ${table}: DELETE WHERE ${where}  →  ${count} row(s)`);
  }
  console.log(
    `  product_images: ${productImageCount.rows[0].n} row(s) will cascade when approved products are deleted`,
  );

  console.log(`\nTOTAL PROPOSED ROW DELETIONS: ${totalRows} (+ product_images cascade)`);
  console.log("\nNO DATABASE ROWS MODIFIED IN DRY-RUN.");

  return { ok: true, steps, counts: { paymentCount, saleItemCount, purchasePaymentCount, purchaseItemCount } };
}

async function applyCleanup(client) {
  const dry = await printDryRunReport(client);
  if (!dry.ok) {
    throw new Error("Safety checks failed; refusing to apply deletions.");
  }

  console.log("\n=== APPLYING CLEANUP (transaction) ===");
  await client.query("BEGIN");
  try {
    const results = [];
    const exec = async (label, sql, params) => {
      const res = await client.query(sql, params);
      results.push({ label, count: res.rowCount ?? 0 });
      console.log(`  ${label}: deleted ${res.rowCount ?? 0} row(s)`);
    };

    await exec(
      "payments",
      "DELETE FROM payments WHERE sale_id = ANY($1::int[])",
      [APPROVED.saleIds],
    );
    await exec(
      "sale_items",
      "DELETE FROM sale_items WHERE sale_id = ANY($1::int[])",
      [APPROVED.saleIds],
    );
    await exec(
      "historical_bills",
      "DELETE FROM historical_bills WHERE id = ANY($1::int[])",
      [APPROVED.historicalBillIds],
    );
    await exec("sales", "DELETE FROM sales WHERE id = ANY($1::int[])", [APPROVED.saleIds]);
    await exec(
      "purchase_payments",
      "DELETE FROM purchase_payments WHERE purchase_id = ANY($1::int[])",
      [APPROVED.purchaseIds],
    );
    await exec(
      "purchase_items",
      "DELETE FROM purchase_items WHERE purchase_id = ANY($1::int[])",
      [APPROVED.purchaseIds],
    );
    await exec(
      "purchases",
      "DELETE FROM purchases WHERE id = ANY($1::int[])",
      [APPROVED.purchaseIds],
    );
    await exec("users", "DELETE FROM users WHERE id = ANY($1::int[])", [APPROVED.userIds]);
    await exec(
      "customers",
      "DELETE FROM customers WHERE id = ANY($1::int[])",
      [APPROVED.customerIds],
    );
    await exec(
      "products",
      "DELETE FROM products WHERE id = ANY($1::int[])",
      [APPROVED.productIds],
    );

    await client.query("COMMIT");
    console.log("\nTRANSACTION: COMMITTED");
    return results;
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("\nTRANSACTION: ROLLED BACK");
    throw err;
  }
}

async function printPostApplyVerification(client, sessionCountBefore) {
  console.log("\n=== POST-APPLY VERIFICATION ===");

  const remaining = async (table, ids) => {
    const res = await client.query(
      `SELECT COUNT(*)::int AS n FROM ${table} WHERE id = ANY($1::int[])`,
      [ids],
    );
    return res.rows[0].n;
  };

  const groups = [
    ["users", APPROVED.userIds],
    ["customers", APPROVED.customerIds],
    ["products", APPROVED.productIds],
    ["sales", APPROVED.saleIds],
    ["purchases", APPROVED.purchaseIds],
    ["historical_bills", APPROVED.historicalBillIds],
  ];

  let allGone = true;
  for (const [table, ids] of groups) {
    const n = await remaining(table, ids);
    console.log(`  remaining approved ${table}: ${n}`);
    if (n > 0) allGone = false;
  }

  const protectedFailures = await verifyProtectedRecords(client);
  if (protectedFailures.length) {
    console.log("  protected records: FAIL");
    for (const f of protectedFailures) console.log(`    - ${f}`);
  } else {
    console.log("  protected records: PASS (user/customer/product/sale/attendance id 1 present)");
  }

  const sessionCountAfter = await client.query("SELECT COUNT(*)::int AS n FROM session");
  console.log(`  session rows before: ${sessionCountBefore}, after: ${sessionCountAfter.rows[0].n}`);
  if (sessionCountBefore !== sessionCountAfter.rows[0].n) {
    console.log("  session table: WARNING — row count changed unexpectedly");
  } else {
    console.log("  session table: unchanged");
  }

  const counts = await client.query(`
    SELECT
      (SELECT COUNT(*)::int FROM users) AS users,
      (SELECT COUNT(*)::int FROM customers) AS customers,
      (SELECT COUNT(*)::int FROM products) AS products,
      (SELECT COUNT(*)::int FROM sales) AS sales,
      (SELECT COUNT(*)::int FROM purchases) AS purchases,
      (SELECT COUNT(*)::int FROM historical_bills) AS historical_bills
  `);
  const c = counts.rows[0];
  console.log("\nREMAINING TABLE COUNTS");
  console.log(`  users: ${c.users}`);
  console.log(`  customers: ${c.customers}`);
  console.log(`  products: ${c.products}`);
  console.log(`  sales: ${c.sales}`);
  console.log(`  purchases: ${c.purchases}`);
  console.log(`  historical_bills: ${c.historical_bills}`);

  return allGone && protectedFailures.length === 0;
}

async function main() {
  const { apply, dryRun } = parseArgs(process.argv.slice(2));
  loadEnv();
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }

  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 20000,
  });
  await client.connect();

  try {
    const sessionBefore = await client.query("SELECT COUNT(*)::int AS n FROM session");
    const sessionCountBefore = sessionBefore.rows[0].n;

    if (dryRun && !apply) {
      const report = await printDryRunReport(client);
      process.exit(report.ok ? 0 : 1);
    }

    if (apply) {
      await applyCleanup(client);
      const ok = await printPostApplyVerification(client, sessionCountBefore);
      process.exit(ok ? 0 : 1);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("CLEANUP_ERROR:", err.message);
  process.exit(1);
});
