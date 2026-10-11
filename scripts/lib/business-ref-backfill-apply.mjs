/**
 * Transactional backfill apply (local / approved DB only).
 * Uses advisory lock + optimistic NULL checks on reference columns.
 */
import {
  BACKFILL_APPLY_ADVISORY_LOCK_KEY,
  buildBackfillPlan,
  counterSeedRows,
  normalizeNullableText,
  sliceBackfillApplyUpdates,
  validateBackfillPlanForApply,
} from "../../lib/jewellery-items/src/businessReferenceBackfillApply.ts";

export { buildBackfillPlan, validateBackfillPlanForApply, sliceBackfillApplyUpdates, counterSeedRows };

export async function loadBackfillRows(client) {
  const products = (
    await client.query(
      `SELECT id, name, barcode, display_code, item_type_key, metal_type, category::text AS category
       FROM products ORDER BY id`,
    )
  ).rows;

  const purchases = (
    await client.query(`SELECT id, bill_number, purchase_number FROM purchases ORDER BY id`)
  ).rows;

  const materialLots = (
    await client.query(
      `SELECT id, purchase_id, material_name, lot_code FROM material_stock_lots ORDER BY id`,
    )
  ).rows;

  return { products, purchases, materialLots };
}

/**
 * @param {import("pg").Client | import("pg").PoolClient} client — must already be in a transaction
 * @param {{ prefixCollisionNotes?: string[] }} [options]
 */
export async function applyBusinessReferenceBackfillInTransaction(client, options = {}) {
  await client.query("SELECT pg_advisory_xact_lock($1)", [BACKFILL_APPLY_ADVISORY_LOCK_KEY]);

  const rows = await loadBackfillRows(client);
  const plan = buildBackfillPlan(rows, options.prefixCollisionNotes ?? []);
  const validation = validateBackfillPlanForApply(plan, rows);
  if (!validation.ok) {
    const err = new Error("BACKFILL_ABORT: proposed reference collisions");
    err.code = "BACKFILL_ABORT";
    err.abortReasons = validation.abortReasons;
    throw err;
  }

  const slice = sliceBackfillApplyUpdates(plan);
  const purchaseById = new Map(rows.purchases.map((p) => [p.id, p]));

  let purchasesUpdated = 0;
  for (const m of slice.purchases) {
    const prev = normalizeNullableText(purchaseById.get(m.id)?.purchase_number);
    const res = await client.query(
      `UPDATE purchases
       SET purchase_number = $1
       WHERE id = $2
         AND purchase_number IS NOT DISTINCT FROM $3`,
      [m.proposed_purchase_number, m.id, prev],
    );
    if (res.rowCount !== 1) {
      throw new Error(
        `BACKFILL_PURCHASE_ROW_MISMATCH: id=${m.id} expected purchase_number ${JSON.stringify(prev)}`,
      );
    }
    purchasesUpdated += 1;
  }

  let lotsUpdated = 0;
  for (const m of slice.materialLots) {
    const prev = normalizeNullableText(rows.materialLots.find((l) => l.id === m.id)?.lot_code);
    const res = await client.query(
      `UPDATE material_stock_lots
       SET lot_code = $1
       WHERE id = $2
         AND lot_code IS NOT DISTINCT FROM $3`,
      [m.proposed_lot_code, m.id, prev],
    );
    if (res.rowCount !== 1) {
      throw new Error(`BACKFILL_LOT_ROW_MISMATCH: id=${m.id} expected lot_code ${JSON.stringify(prev)}`);
    }
    lotsUpdated += 1;
  }

  let productsUpdated = 0;
  for (const m of slice.products) {
    const row = rows.products.find((p) => p.id === m.id);
    const prevDisplay = normalizeNullableText(row?.display_code);
    const barcode = normalizeNullableText(row?.barcode);
    const res = await client.query(
      `UPDATE products
       SET display_code = $1
       WHERE id = $2
         AND display_code IS NOT DISTINCT FROM $3
         AND barcode IS NOT DISTINCT FROM $4`,
      [m.proposed_display_code, m.id, prevDisplay, barcode],
    );
    if (res.rowCount !== 1) {
      throw new Error(
        `BACKFILL_PRODUCT_ROW_MISMATCH: id=${m.id} display_code=${JSON.stringify(prevDisplay)} barcode=${JSON.stringify(barcode)}`,
      );
    }
    productsUpdated += 1;
  }

  let countersUpserted = 0;
  for (const { namespace, lastValue } of counterSeedRows(slice.counterNamespaces)) {
    await client.query(
      `INSERT INTO business_ref_counters (namespace, last_value)
       VALUES ($1, $2)
       ON CONFLICT (namespace) DO UPDATE
         SET last_value = GREATEST(business_ref_counters.last_value, EXCLUDED.last_value)`,
      [namespace, lastValue],
    );
    countersUpserted += 1;
  }

  const { applyMovementReferenceBackfill } = await import("./movement-reference-backfill.mjs");
  const movementRefs = await applyMovementReferenceBackfill(client);

  return {
    plan,
    validation,
    applied: {
      purchasesUpdated,
      lotsUpdated,
      productsUpdated,
      countersUpserted,
      movementRefs,
    },
  };
}
