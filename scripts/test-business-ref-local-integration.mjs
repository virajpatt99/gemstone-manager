/**
 * PostgreSQL integration tests for business-reference counters (local clone only).
 *
 * Run (interactive password):
 *   .\scripts\run-business-ref-local-integration.ps1
 *
 * Or (session env, no DATABASE_URL):
 *   $env:BUSINESS_REF_DRY_RUN_DATABASE_URL = 'postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify'
 *   $env:PGPASSWORD = '...'
 *   npm exec --prefix scripts tsx -- scripts/test-business-ref-local-integration.mjs --require-isolated-clone
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  allocateMaterialLotCode,
  allocateProductDisplayCode,
  allocatePurchaseNumber,
} from "../lib/jewellery-items/src/businessReferenceAllocator.ts";
import { createPostgresBusinessRefCounterAdapter } from "../artifacts/api-server/src/lib/businessRefCounter.ts";
import {
  connectionStringForLocalPool,
  parseRequireIsolatedClone,
  resolveBusinessRefLocalUrl,
  safeDatabaseTargetSummary,
} from "./lib/business-ref-local-db.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
/** Resolve pg + drizzle-orm from @workspace/db (already a scripts workspace dependency). */
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");
const { drizzle } = requireDb("drizzle-orm/node-postgres");
const { sql } = requireDb("drizzle-orm");

const requireIsolated = parseRequireIsolatedClone();
const { url: baseUrl, connectionSource } = resolveBusinessRefLocalUrl({ requireIsolated });
const connectionString = connectionStringForLocalPool(baseUrl);
const target = safeDatabaseTargetSummary(baseUrl);

console.log(`connectionSource: ${connectionSource}`);
console.log(`databaseTarget: ${JSON.stringify(target)}`);

const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const testNs = `INTEG_TEST_${runId}`;
const testBill = `__bizref_integ_${runId}__`;
const testProductName = `__bizref_integ_product_${runId}__`;

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const pool = new pg.Pool({ connectionString, max: 12 });
const db = drizzle(pool);

const created = {
  purchaseIds: [],
  productIds: [],
  lotIds: [],
  counterNamespaces: [testNs, `${testNs}_CONC`],
  purchaseNumber: null,
};

async function cleanup() {
  for (const lotId of created.lotIds) {
    await pool.query("DELETE FROM material_lot_movements WHERE material_lot_id = $1", [lotId]);
    await pool.query("DELETE FROM material_stock_lots WHERE id = $1", [lotId]);
  }
  for (const productId of created.productIds) {
    await pool.query("DELETE FROM stock_movements WHERE product_id = $1", [productId]);
    await pool.query("DELETE FROM products WHERE id = $1", [productId]);
  }
  for (const purchaseId of created.purchaseIds) {
    await pool.query("DELETE FROM purchase_items WHERE purchase_id = $1", [purchaseId]);
    await pool.query("DELETE FROM purchases WHERE id = $1", [purchaseId]);
  }
  for (const ns of created.counterNamespaces) {
    await pool.query("DELETE FROM business_ref_counters WHERE namespace = $1", [ns]);
  }
  // PUR / LOT:* counters touched by chain test — remove only rows from this run's purchase number
  if (created.purchaseNumber) {
    await pool.query("DELETE FROM business_ref_counters WHERE namespace = $1", ["PUR"]);
    await pool.query("DELETE FROM business_ref_counters WHERE namespace = $1", [
      `LOT:${created.purchaseNumber}`,
    ]);
  }
}

try {
  // 1) Monotonic allocation in one transaction
  const mono = await db.transaction(async (tx) => {
    const adapter = createPostgresBusinessRefCounterAdapter(tx);
    const a = await adapter.reserveNext(testNs);
    const b = await adapter.reserveNext(testNs);
    return { a, b };
  });
  check("counter_monotonic_in_tx", mono.a === 1 && mono.b === 2, `a=${mono.a} b=${mono.b}`);

  // 2) Concurrent allocations — distinct values
  const concNs = `${testNs}_CONC`;
  const workers = 8;
  const concurrent = await Promise.all(
    Array.from({ length: workers }, () =>
      db.transaction(async (tx) => {
        const adapter = createPostgresBusinessRefCounterAdapter(tx);
        return adapter.reserveNext(concNs);
      }),
    ),
  );
  const uniq = new Set(concurrent);
  check(
    "counter_concurrent_unique",
    uniq.size === workers,
    `values=${[...uniq].sort((x, y) => x - y).join(",")}`,
  );
  check(
    "counter_concurrent_range",
    Math.min(...concurrent) === 1 && Math.max(...concurrent) === workers,
  );

  // 3) Uniqueness — duplicate display_code rejected
  let duplicateBlocked = false;
  try {
    await db.transaction(async (tx) => {
      const adapter = createPostgresBusinessRefCounterAdapter(tx);
      const { displayCode } = await allocateProductDisplayCode(adapter, {
        itemTypeKey: "vinti",
        metalType: "gold",
        legacyCategory: "rings",
      });
      const dupCode = displayCode;
      await tx.execute(sql`
        INSERT INTO products (name, category, weight, purity, quantity, display_code, status)
        VALUES (${testProductName}, 'rings', '1.000', '22K', 0, ${dupCode}, 'in_stock')
      `);
      const { rows } = await tx.execute(sql`SELECT id FROM products WHERE name = ${testProductName}`);
      const id = rows[0]?.id;
      if (id) created.productIds.push(Number(id));
      await tx.execute(sql`
        INSERT INTO products (name, category, weight, purity, quantity, display_code, status)
        VALUES (${`${testProductName}_dup`}, 'rings', '1.000', '22K', 0, ${dupCode}, 'in_stock')
      `);
    });
  } catch {
    duplicateBlocked = true;
  }
  check("display_code_unique_index", duplicateBlocked);

  // 4) Purchase + lot code chain (synthetic rows)
  const chain = await db.transaction(async (tx) => {
    const adapter = createPostgresBusinessRefCounterAdapter(tx);
    const purchaseNumber = await allocatePurchaseNumber(adapter, "gold");
    const { lotCode } = await allocateMaterialLotCode(adapter, { purchaseNumber });

    const purchaseInsert = await tx.execute(sql`
      INSERT INTO purchases (
        bill_number, purchase_number, purchase_date, supplier_name,
        total_amount, amount_paid, remaining_amount, status
      ) VALUES (
        ${testBill}, ${purchaseNumber}, CURRENT_DATE, ${"INTEG TEST SUPPLIER"},
        ${100}, ${0}, ${100}, ${"pending"}
      ) RETURNING id
    `);
    const purchaseId = Number(purchaseInsert.rows[0]?.id);
    created.purchaseIds.push(purchaseId);
    created.purchaseNumber = purchaseNumber;

    const itemInsert = await tx.execute(sql`
      INSERT INTO purchase_items (purchase_id, intake_type, pcs, metal_type, purity, line_total)
      VALUES (${purchaseId}, ${"material"}, ${1}, ${"gold"}, ${"22K"}, ${"100"})
      RETURNING id
    `);
    const purchaseItemId = Number(itemInsert.rows[0]?.id);

    const lotInsert = await tx.execute(sql`
      INSERT INTO material_stock_lots (
        purchase_id, purchase_item_id, material_name, metal_type, purity,
        net_weight, pcs, lot_origin, lot_code, remaining_net_weight, original_net_weight, status
      ) VALUES (
        ${purchaseId}, ${purchaseItemId}, ${`__bizref_integ_lot_${runId}__`}, ${"gold"}, ${"22K"},
        ${"1.000"}, ${1}, ${"purchase"}, ${lotCode}, ${"1.000"}, ${"1.000"}, ${"available"}
      ) RETURNING id, lot_code
    `);
    const lotId = Number(lotInsert.rows[0]?.id);
    created.lotIds.push(lotId);

    return { purchaseNumber, lotCode, purchaseId, lotId };
  });

  check("purchase_number_format", /^PUR-\d{4}$/.test(chain.purchaseNumber), chain.purchaseNumber);
  check(
    "lot_code_linked_to_purchase_number",
    chain.lotCode.startsWith(`LOT-${chain.purchaseNumber}-`),
    chain.lotCode,
  );

  const { rows: idxRows } = await pool.query(
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN (
      'products_display_code_unique', 'purchases_purchase_book_number_unique', 'material_stock_lots_lot_code_unique'
    ) ORDER BY indexname`,
  );
  check("stage2a_indexes_present", idxRows.length === 3, `count=${idxRows.length}`);
} finally {
  await cleanup().catch((err) => {
    console.error("cleanup_error:", err instanceof Error ? err.message : String(err));
    failed++;
  });
  await pool.end();
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll local business-reference integration checks passed");
