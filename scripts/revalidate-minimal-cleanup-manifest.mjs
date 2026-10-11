/**
 * READ-ONLY: refresh minimal cleanup plan + validate proposed IDs + orphan FK investigation.
 *
 *   node scripts/revalidate-minimal-cleanup-manifest.mjs --allow-configured-target
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadWorkspaceEnv, safeDatabaseTargetSummary } from "./lib/dry-run-db-target.mjs";
import { spawnSync } from "node:child_process";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

const OUT_MANIFEST = path.join(root, "scripts", "output", "minimal-test-data-cleanup-dry-run.json");
const OUT_VALIDATION = path.join(root, "scripts", "output", "minimal-cleanup-revalidation.json");

function targetFingerprint(target) {
  return `${target.host}|${target.port}|${target.database}`;
}

async function validateIds(client, table, ids) {
  if (!ids.length) return { missing: [], found: [] };
  const { rows } = await client.query(`SELECT id FROM ${table} WHERE id = ANY($1::int[]) ORDER BY id`, [ids]);
  const found = rows.map((r) => r.id);
  const foundSet = new Set(found);
  const missing = ids.filter((id) => !foundSet.has(id));
  return { missing, found };
}

async function validateFk(client, sql, params, label) {
  const { rows } = await client.query(sql, params);
  return { label, rows };
}

async function main() {
  if (!process.argv.includes("--allow-configured-target")) {
    throw new Error("Refusing without --allow-configured-target");
  }

  spawnSync(process.execPath, ["scripts/minimal-test-data-cleanup-dry-run.mjs", "--allow-configured-target"], {
    cwd: root,
    stdio: "inherit",
  });

  const manifest = JSON.parse(fs.readFileSync(OUT_MANIFEST, "utf8"));
  const proposed = manifest.proposedDeletionIds;
  const orphans = manifest.orphanRecordsForReview ?? [];

  loadWorkspaceEnv(root);
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL not set");
  const target = safeDatabaseTargetSummary(url);
  const fp = targetFingerprint(target);

  const client = new Client({ connectionString: url, application_name: "minimal-cleanup-revalidate" });
  await client.connect();

  const idChecks = {};
  for (const [table, ids] of Object.entries(proposed)) {
    if (!Array.isArray(ids) || ids.length === 0) continue;
    const safeTable = table.replace(/[^a-z_]/g, "");
    idChecks[safeTable] = await validateIds(client, safeTable, ids);
  }

  const productIds = proposed.products ?? [];
  const customerIds = proposed.customers ?? [];

  const fkChecks = [];

  if (proposed.sales?.length) {
    fkChecks.push(
      await validateFk(
        client,
        `SELECT si.id AS sale_item_id, si.sale_id, si.product_id,
                s.customer_id, s.total_amount::float AS sale_total
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         WHERE si.sale_id = ANY($1::int[])`,
        [proposed.sales],
        "sale_items_link_to_sales_and_products",
      ),
    );
  }

  if (proposed.payments?.length) {
    fkChecks.push(
      await validateFk(
        client,
        `SELECT p.id, p.sale_id, p.amount::float AS amount FROM payments p WHERE p.id = ANY($1::int[])`,
        [proposed.payments],
        "payments_link_to_sales",
      ),
    );
  }

  if (proposed.stock_movements?.length) {
    fkChecks.push(
      await validateFk(
        client,
        `SELECT id, product_id, movement_type, entity_type, entity_id
         FROM stock_movements WHERE id = ANY($1::int[])`,
        [proposed.stock_movements],
        "stock_movements_products",
      ),
    );
  }

  const orphanInvestigation = [];

  const purchaseIds = orphans.filter((o) => o.table === "purchases").flatMap((o) => o.ids);
  for (const pid of purchaseIds) {
    const chain = await client.query(
      `SELECT p.id AS purchase_id, p.purchase_number, p.bill_number, p.total_amount::float AS total_amount,
              p.status, p.created_at,
              LEFT(COALESCE(p.notes, ''), 80) AS notes_prefix,
              pi.id AS purchase_item_id, pi.intake_type, pi.product_id, pi.metal_type,
              pi.line_total, pi.created_at AS item_created_at,
              ml.id AS material_lot_id, ml.lot_code, ml.purchase_item_id AS lot_purchase_item_id,
              ml.remaining_net_weight::float AS lot_remaining_g
       FROM purchases p
       LEFT JOIN purchase_items pi ON pi.purchase_id = p.id
       LEFT JOIN material_stock_lots ml ON ml.purchase_id = p.id OR ml.purchase_item_id = pi.id
       WHERE p.id = $1`,
      [pid],
    );
    const productsFromItem = chain.rows[0]?.purchase_item_id
      ? (
          await client.query(`SELECT id FROM products WHERE source_purchase_item_id = $1`, [
            chain.rows[0].purchase_item_id,
          ])
        ).rows.map((r) => r.id)
      : [];
    const lotIds = [...new Set(chain.rows.map((r) => r.material_lot_id).filter(Boolean))];
    let lotMovements = [];
    if (lotIds.length) {
      lotMovements = (
        await client.query(
          `SELECT id, material_lot_id, movement_type, entity_type, entity_id, created_at
           FROM material_lot_movements WHERE material_lot_id = ANY($1::int[]) ORDER BY id`,
          [lotIds],
        )
      ).rows;
    }
    orphanInvestigation.push({
      purchase_id: pid,
      chain: chain.rows.map((r) => ({
        purchase_id: r.purchase_id,
        purchase_number: r.purchase_number,
        bill_number: r.bill_number,
        total_amount: r.total_amount,
        status: r.status,
        created_at: r.created_at,
        notes_prefix: r.notes_prefix,
        purchase_item_id: r.purchase_item_id,
        intake_type: r.intake_type,
        product_id_on_item: r.product_id,
        products_sourced_from_item: productsFromItem,
        material_lot_id: r.material_lot_id,
        lot_code: r.lot_code,
        lot_remaining_g: r.lot_remaining_g,
      })),
      material_lot_movements: lotMovements,
      linkageAssessment: {
        fk_purchase_to_lot: lotIds.length > 0,
        fk_purchase_item_null_product: chain.rows.every((r) => !r.product_id || r.intake_type === "material"),
        products_1585_1594_from_this_item: productsFromItem.filter((id) => productIds.includes(id)),
        same_demo_window_as_products:
          chain.rows.length > 0 && productIds.length > 0
            ? "compare created_at manually — automated verdict below"
            : "n/a",
      },
    });
  }

  const productTimes = productIds.length
    ? (
        await client.query(
          `SELECT MIN(created_at) AS min_created, MAX(created_at) AS max_created FROM products WHERE id = ANY($1::int[])`,
          [productIds],
        )
      ).rows[0]
    : null;

  let orphanVerdict = "PRESERVE_PENDING_REVIEW";
  let orphanVerdictReason =
    "Material purchase chain is FK-linked to lot 421 but not to product IDs 1585–1594; no TEST marker in notes prefix.";

  if (orphanInvestigation.length === 1) {
    const inv = orphanInvestigation[0];
    const linkedProducts = inv.linkageAssessment.products_1585_1594_from_this_item ?? [];
    const onlyLotsInDb =
      (await client.query(`SELECT COUNT(*)::int AS c FROM material_stock_lots`)).rows[0].c === 1;
    const onlyPurchasesInDb =
      (await client.query(`SELECT COUNT(*)::int AS c FROM purchases`)).rows[0].c === 1;

    if (linkedProducts.length > 0) {
      orphanVerdict = "INCLUDE_AS_TEST_DEMO";
      orphanVerdictReason = `Products ${linkedProducts.join(", ")} reference purchase_item from this chain.`;
    } else if (onlyLotsInDb && onlyPurchasesInDb && inv.linkageAssessment.fk_purchase_to_lot) {
      orphanVerdict = "LIKELY_SAME_TEST_SESSION";
      orphanVerdictReason =
        "Only purchase and only material lot in DB; FK purchase_item→lot; not linked to finished products — operator may include in minimal cleanup after confirming material intake was test-only.";
    } else {
      orphanVerdict = "PRESERVE_UNCERTAIN";
      orphanVerdictReason =
        "FK chain exists but no product source link; could be real material inventory — exclude from auto-delete.";
    }
  }

  const fkViolations = [];
  for (const check of fkChecks) {
    if (check.label === "sale_items_link_to_sales_and_products") {
      for (const row of check.rows) {
        if (!productIds.includes(row.product_id)) {
          fkViolations.push({ issue: "sale_item_product_not_in_proposed_products", row });
        }
        if (!customerIds.includes(row.customer_id)) {
          fkViolations.push({ issue: "sale_customer_not_in_proposed_customers", row });
        }
      }
    }
    if (check.label === "payments_link_to_sales") {
      for (const row of check.rows) {
        if (!proposed.sales.includes(row.sale_id)) {
          fkViolations.push({ issue: "payment_sale_mismatch", row });
        }
      }
    }
    if (check.label === "stock_movements_products") {
      for (const row of check.rows) {
        if (!productIds.includes(row.product_id)) {
          fkViolations.push({ issue: "stock_movement_product_mismatch", row });
        }
      }
    }
  }

  const allMissing = Object.entries(idChecks).flatMap(([table, v]) =>
    v.missing.map((id) => ({ table, id })),
  );

  await client.end();

  const validation = {
    generatedAt: new Date().toISOString(),
    readOnly: true,
    target,
    targetFingerprint: fp,
    manifestGeneratedAt: manifest.generatedAt,
    manifestStale: manifest.target?.host !== target.host || manifest.target?.database !== target.database,
    proposedDeletionCounts: manifest.proposedDeletionCounts,
    idExistenceChecks: Object.fromEntries(
      Object.entries(idChecks).map(([t, v]) => [t, { expected: v.found.length + v.missing.length, found: v.found.length, missing: v.missing }]),
    ),
    missingIds: allMissing,
    fkViolations,
    productCreatedRange: productTimes,
    orphanInvestigation,
    orphanVerdict,
    orphanVerdictReason,
    recommendedOrphanDeletionIds:
      orphanVerdict === "INCLUDE_AS_TEST_DEMO" || orphanVerdict === "LIKELY_SAME_TEST_SESSION"
        ? {
            note: "NOT approved — operator must confirm before adding to execute allowlist",
            purchases: purchaseIds,
            purchase_items: orphans.find((o) => o.table === "purchase_items")?.ids ?? [],
            purchase_payments: orphans.find((o) => o.table === "purchase_payments")?.ids ?? [],
            material_stock_lots: orphans.find((o) => o.table === "material_stock_lots")?.ids ?? [],
            material_lot_movements: orphans.find((o) => o.table === "material_lot_movements")?.ids ?? [],
          }
        : null,
    verifiedCoreScopeReady: allMissing.length === 0 && fkViolations.length === 0,
    destructiveExecution: "NOT_RUN",
  };

  fs.writeFileSync(OUT_VALIDATION, JSON.stringify(validation, null, 2), "utf8");

  console.log(
    JSON.stringify(
      {
        ok: true,
        validationPath: OUT_VALIDATION,
        manifestPath: OUT_MANIFEST,
        targetFingerprint: fp,
        missingIdCount: allMissing.length,
        fkViolationCount: fkViolations.length,
        verifiedCoreScopeReady: validation.verifiedCoreScopeReady,
        orphanVerdict,
      },
      null,
      2,
    ),
  );
  if (allMissing.length || fkViolations.length) process.exit(2);
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: e.message || String(e) }));
  process.exit(1);
});
