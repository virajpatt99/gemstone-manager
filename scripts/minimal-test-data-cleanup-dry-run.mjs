/**
 * READ-ONLY minimal business cleanup plan — test products/customers + verified dependents only.
 * No DELETE/UPDATE. Redacts customer names/mobiles in output.
 *
 *   node scripts/minimal-test-data-cleanup-dry-run.mjs --allow-configured-target
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadWorkspaceEnv, safeDatabaseTargetSummary } from "./lib/dry-run-db-target.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

const OUT_PATH = path.join(root, "scripts", "output", "minimal-test-data-cleanup-dry-run.json");
const OWNER_USER_ID = 1;
const TEST_MARKERS = /^(TEST|E2E-|test_|e2e-|__bizref)/i;
const E2E_HINT = /\b(E2E|verify-doc|bizref_integ)\b/i;

function loadConnection() {
  if (!process.argv.includes("--allow-configured-target")) {
    throw new Error("Refusing without --allow-configured-target (explicit production review).");
  }
  loadWorkspaceEnv(root);
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL not set.");
  return { url, target: safeDatabaseTargetSummary(url) };
}

function classifyProduct(row) {
  const texts = [row.name, row.barcode, row.display_code, row.notes].filter(Boolean).join(" ");
  if (TEST_MARKERS.test(texts) || E2E_HINT.test(texts)) return "confirmed_test_marker";
  return "in_scope_unmarked";
}

function classifyCustomer(row) {
  if (row.id === 1) return "protected_default_id";
  const texts = [row.name, row.notes].filter(Boolean).join(" ");
  if (TEST_MARKERS.test(texts) || E2E_HINT.test(texts)) return "confirmed_test_marker";
  return "in_scope_unmarked";
}

async function idsFromQuery(client, sql, params = []) {
  const { rows } = await client.query(sql, params);
  return rows.map((r) => r.id);
}

async function main() {
  const { url, target } = loadConnection();
  const client = new Client({ connectionString: url, application_name: "minimal-cleanup-dry-run" });
  await client.connect();

  const products = (
    await client.query(
      `SELECT id, display_code, barcode, category::text AS category, quantity,
              CASE WHEN name ~* '^(test|e2e)' THEN true ELSE false END AS name_looks_test
       FROM products ORDER BY id`,
    )
  ).rows;

  const customers = (
    await client.query(
      `SELECT id,
              CASE WHEN name ~* '^(test|e2e)' OR mobile ~* '^9999' THEN true ELSE false END AS looks_test
       FROM customers ORDER BY id`,
    )
  ).rows;

  const productPlan = products.map((p) => ({
    id: p.id,
    display_code: p.display_code,
    category: p.category,
    quantity: p.quantity,
    classification: classifyProduct(p),
    name_looks_test: p.name_looks_test,
  }));

  const customerPlan = customers.map((c) => ({
    id: c.id,
    classification: classifyCustomer(c),
    looks_test: c.looks_test,
  }));

  const candidateProductIds = productPlan.map((p) => p.id);
  const candidateCustomerIds = customerPlan.filter((c) => c.classification !== "protected_default_id").map((c) => c.id);

  const uncertain = [];
  if (products.length !== 10) {
    uncertain.push({ reason: "product_count_changed", expected: 10, actual: products.length });
  }
  if (customers.length !== 2) {
    uncertain.push({ reason: "customer_count_changed", expected: 2, actual: customers.length });
  }
  for (const c of customerPlan) {
    if (c.classification === "protected_default_id") {
      uncertain.push({ reason: "customer_id_1_present", note: "Review if id=1 is demo customer vs shop default" });
    }
  }

  const saleIds = candidateCustomerIds.length
    ? await idsFromQuery(
        client,
        `SELECT id FROM sales WHERE customer_id = ANY($1::int[])`,
        [candidateCustomerIds],
      )
    : [];
  const saleItemIds = saleIds.length
    ? await idsFromQuery(client, `SELECT id FROM sale_items WHERE sale_id = ANY($1::int[])`, [saleIds])
    : [];
  const paymentIds = saleIds.length
    ? await idsFromQuery(client, `SELECT id FROM payments WHERE sale_id = ANY($1::int[])`, [saleIds])
    : [];

  const orphanSales = await idsFromQuery(
    client,
    `SELECT s.id FROM sales s
     LEFT JOIN customers c ON c.id = s.customer_id
     WHERE s.customer_id IS NULL OR s.customer_id = ANY($1::int[])`,
    [candidateCustomerIds],
  );
  const allSaleIds = [...new Set([...saleIds, ...orphanSales])];

  const purchaseIdsFromProducts = candidateProductIds.length
    ? await idsFromQuery(
        client,
        `SELECT DISTINCT purchase_id AS id FROM purchase_items WHERE product_id = ANY($1::int[]) AND purchase_id IS NOT NULL`,
        [candidateProductIds],
      )
    : [];
  const purchaseItemIds = candidateProductIds.length
    ? await idsFromQuery(client, `SELECT id FROM purchase_items WHERE product_id = ANY($1::int[])`, [candidateProductIds])
    : [];
  const purchasePaymentIds = purchaseIdsFromProducts.length
    ? await idsFromQuery(client, `SELECT id FROM purchase_payments WHERE purchase_id = ANY($1::int[])`, [purchaseIdsFromProducts])
    : [];

  const stockMovementIds = candidateProductIds.length
    ? await idsFromQuery(client, `SELECT id FROM stock_movements WHERE product_id = ANY($1::int[])`, [candidateProductIds])
    : [];
  const stockAdjustmentIds = candidateProductIds.length
    ? await idsFromQuery(client, `SELECT id FROM stock_adjustments WHERE product_id = ANY($1::int[])`, [candidateProductIds])
    : [];
  const openingStockIds = candidateProductIds.length
    ? await idsFromQuery(client, `SELECT id FROM opening_stock_records WHERE product_id = ANY($1::int[])`, [candidateProductIds])
    : [];
  const productImageIds = candidateProductIds.length
    ? await idsFromQuery(client, `SELECT id FROM product_images WHERE product_id = ANY($1::int[])`, [candidateProductIds])
    : [];

  const materialLotMovementIds = candidateProductIds.length
    ? await idsFromQuery(
        client,
        `SELECT id FROM material_lot_movements
         WHERE (entity_type = 'product' AND entity_id = ANY($1::int[]))
            OR (entity_type = 'purchase_item' AND entity_id IN (
              SELECT id FROM purchase_items WHERE product_id = ANY($1::int[])
            ))`,
        [candidateProductIds],
      )
    : [];
  const lotIdsFromMovements = materialLotMovementIds.length
    ? (
        await client.query(`SELECT DISTINCT material_lot_id AS id FROM material_lot_movements WHERE id = ANY($1::int[])`, [
          materialLotMovementIds,
        ])
      ).rows.map((r) => r.id)
    : [];
  const uncertainMaterialLots = [];
  if (lotIdsFromMovements.length) {
    const lotRowCount = (await client.query(`SELECT COUNT(*)::int AS c FROM material_stock_lots`)).rows[0].c;
    if (lotRowCount === lotIdsFromMovements.length) {
      uncertainMaterialLots.push({
        reason: "all_material_lots_tied_to_candidate_products",
        lot_ids: lotIdsFromMovements,
        note: "If lot also used for non-test material, exclude manually",
      });
    }
  }

  const exchangeIds = allSaleIds.length
    ? await idsFromQuery(client, `SELECT id FROM exchanges WHERE original_sale_id = ANY($1::int[])`, [allSaleIds])
    : [];

  const storageHints = productImageIds.length
    ? (
        await client.query(`SELECT id, product_id, LEFT(url, 80) AS url_prefix FROM product_images WHERE id = ANY($1::int[])`, [
          productImageIds,
        ])
      ).rows.map((r) => ({ table: "product_images", id: r.id, product_id: r.product_id, url_prefix: r.url_prefix }))
    : [];

  const orphanReview = [];
  const totalPurchases = (await client.query(`SELECT COUNT(*)::int AS c FROM purchases`)).rows[0].c;
  if (totalPurchases > purchaseIdsFromProducts.length) {
    const unlinkedPurchases = await idsFromQuery(
      client,
      `SELECT id FROM purchases WHERE NOT (id = ANY($1::int[]))`,
      [purchaseIdsFromProducts.length ? purchaseIdsFromProducts : [-1]],
    );
    orphanReview.push({
      table: "purchases",
      ids: unlinkedPurchases,
      reason: "Not linked to candidate products via purchase_items — review for material-only test intake",
    });
    if (unlinkedPurchases.length) {
      const pi = await idsFromQuery(client, `SELECT id FROM purchase_items WHERE purchase_id = ANY($1::int[])`, [unlinkedPurchases]);
      const pp = await idsFromQuery(client, `SELECT id FROM purchase_payments WHERE purchase_id = ANY($1::int[])`, [unlinkedPurchases]);
      orphanReview.push({ table: "purchase_items", ids: pi, reason: "Linked to orphan purchases" });
      orphanReview.push({ table: "purchase_payments", ids: pp, reason: "Linked to orphan purchases" });
    }
  }
  const totalLots = (await client.query(`SELECT COUNT(*)::int AS c FROM material_stock_lots`)).rows[0].c;
  if (totalLots > lotIdsFromMovements.length) {
    const unlinkedLots = await idsFromQuery(
      client,
      `SELECT id FROM material_stock_lots WHERE NOT (id = ANY($1::int[]))`,
      [lotIdsFromMovements.length ? lotIdsFromMovements : [-1]],
    );
    orphanReview.push({
      table: "material_stock_lots",
      ids: unlinkedLots,
      reason: "Not tied to candidate product entity movements — review separately",
    });
    const orphanLotMoves = unlinkedLots.length
      ? await idsFromQuery(client, `SELECT id FROM material_lot_movements WHERE material_lot_id = ANY($1::int[])`, [unlinkedLots])
      : [];
    if (orphanLotMoves.length) {
      orphanReview.push({ table: "material_lot_movements", ids: orphanLotMoves, reason: "Movements on orphan lots" });
    }
  }

  const amountSummary = {
    sales: (
      await client.query(`SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount::numeric),0)::float AS total FROM sales WHERE id = ANY($1::int[])`, [
        allSaleIds.length ? allSaleIds : [-1],
      ])
    ).rows[0],
    payments: (
      await client.query(`SELECT COUNT(*)::int AS n, COALESCE(SUM(amount::numeric),0)::float AS total FROM payments WHERE id = ANY($1::int[])`, [
        paymentIds.length ? paymentIds : [-1],
      ])
    ).rows[0],
    purchases: (
      await client.query(
        `SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount::numeric),0)::float AS total FROM purchases WHERE id = ANY($1::int[])`,
        [purchaseIdsFromProducts.length ? purchaseIdsFromProducts : [-1]],
      )
    ).rows[0],
  };

  await client.end();

  const deletePlan = {
    products: candidateProductIds,
    customers: candidateCustomerIds,
    sales: allSaleIds,
    sale_items: saleItemIds,
    payments: paymentIds,
    purchases: purchaseIdsFromProducts,
    purchase_items: purchaseItemIds,
    purchase_payments: purchasePaymentIds,
    stock_movements: stockMovementIds,
    stock_adjustments: stockAdjustmentIds,
    opening_stock_records: openingStockIds,
    product_images: productImageIds,
    material_lot_movements: materialLotMovementIds,
    material_stock_lots: lotIdsFromMovements,
    exchanges: exchangeIds,
  };

  const preserveMandatory = {
    users: [OWNER_USER_ID, "manager id 528 — preserve per operator"],
    audit_logs: "preserve all",
    session: "preserve all",
    business_ref_counters: "preserve; review GR last_value after cleanup (no auto-reset in dry-run)",
    schema_and_app_config: true,
    owner_avatar_storage: "preserve unless explicitly approved",
  };

  const report = {
    generatedAt: new Date().toISOString(),
    mode: "DRY_RUN_ONLY",
    destructiveExecution: "NOT_RUN",
    target,
    scope: "minimal_test_demo_business_data_only",
    productSummary: { count: products.length, ids: candidateProductIds, rows: productPlan },
    customerSummary: { count: customers.length, ids: candidateCustomerIds, rows: customerPlan },
    amountSummary,
    proposedDeletionIds: deletePlan,
    proposedDeletionCounts: Object.fromEntries(Object.entries(deletePlan).map(([k, v]) => [k, v.length])),
    storageObjectHints: storageHints,
    preserveMandatory,
    orphanRecordsForReview: orphanReview,
    uncertainForReview: [...uncertain, ...uncertainMaterialLots],
    deletionOrder: [
      "payments",
      "sale_items",
      "exchanges (if any)",
      "sales",
      "purchase_payments",
      "purchase_items",
      "material_lot_movements",
      "material_stock_lots (only listed lot ids)",
      "stock_movements",
      "stock_adjustments",
      "opening_stock_records",
      "product_images (+ linked storage objects after URL review)",
      "products",
      "customers (not user accounts)",
    ],
    backupRequiredBeforeExecute: {
      status: "NOT_VERIFIED",
      steps: [
        "pg_dump -Fc to encrypted path (see scripts/prepare-pgdump-backup.ps1)",
        "Restore drill on disposable clone — required before calling backup verified",
      ],
    },
    executeBlockedUntil: ["Operator reviews this JSON", "Backup restore verified", "Explicit written approval"],
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2), "utf8");

  console.log(
    JSON.stringify(
      {
        ok: true,
        outPath: OUT_PATH,
        targetTier: target.tier,
        proposedDeletionCounts: report.proposedDeletionCounts,
        amountSummary,
        uncertainCount: uncertain.length,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: e.message || String(e) }));
  process.exit(1);
});
