/**
 * Local backfill: normalize movement/adjustment references (4-digit suffixes, PUR-#### on purchase links).
 * READ/UPDATE on approved DB only — call inside a transaction.
 */

function pad4(n) {
  return String(Math.max(1, n)).padStart(4, "0");
}

export async function applyMovementReferenceBackfill(client) {
  const stats = {
    purchaseStockMovements: 0,
    purchaseMaterialMovements: 0,
    openingStock: 0,
    stockAdjustments: 0,
    materialOpening: 0,
    materialAdjustments: 0,
  };

  const purStock = await client.query(`
    UPDATE stock_movements sm
    SET reference = p.purchase_number
    FROM purchases p
    WHERE sm.entity_type = 'purchase'
      AND sm.entity_id = p.id
      AND p.purchase_number IS NOT NULL
      AND TRIM(p.purchase_number) <> ''
      AND sm.reference IS DISTINCT FROM p.purchase_number
  `);
  stats.purchaseStockMovements = purStock.rowCount ?? 0;

  const purMat = await client.query(`
    UPDATE material_lot_movements m
    SET reference = p.purchase_number
    FROM purchases p
    WHERE m.entity_type = 'purchase'
      AND m.entity_id = p.id
      AND p.purchase_number IS NOT NULL
      AND TRIM(p.purchase_number) <> ''
      AND m.reference IS DISTINCT FROM p.purchase_number
  `);
  stats.purchaseMaterialMovements = purMat.rowCount ?? 0;

  async function renumberTable(table, prefix, idCol = "id") {
    const { rows } = await client.query(`SELECT ${idCol} AS id FROM ${table} ORDER BY ${idCol} ASC`);
    let n = 0;
    for (const row of rows) {
      n += 1;
      const ref = `${prefix}-${pad4(n)}`;
      await client.query(`UPDATE ${table} SET reference = $1 WHERE ${idCol} = $2`, [ref, row.id]);
    }
    return n;
  }

  stats.openingStock = await renumberTable("opening_stock_records", "OS");
  stats.stockAdjustments = await renumberTable("stock_adjustments", "ADJ");
  stats.materialOpening = await renumberTable("material_opening_records", "MOS");
  stats.materialAdjustments = await renumberTable("material_adjustments", "MAD");

  await client.query(`
    UPDATE stock_movements sm
    SET reference = os.reference
    FROM opening_stock_records os
    WHERE sm.movement_type = 'opening_stock'
      AND sm.entity_type = 'opening_stock'
      AND sm.entity_id = os.id
      AND sm.reference IS DISTINCT FROM os.reference
  `);

  await client.query(`
    UPDATE stock_movements sm
    SET reference = sa.reference
    FROM stock_adjustments sa
    WHERE sm.entity_type = 'stock_adjustment'
      AND sm.entity_id = sa.id
      AND sm.reference IS DISTINCT FROM sa.reference
  `);

  await client.query(`
    UPDATE material_lot_movements m
    SET reference = mo.reference
    FROM material_opening_records mo
    WHERE m.entity_type = 'material_opening'
      AND m.entity_id = mo.id
      AND m.reference IS DISTINCT FROM mo.reference
  `);

  await client.query(`
    UPDATE material_lot_movements m
    SET reference = ma.reference
    FROM material_adjustments ma
    WHERE m.entity_type = 'material_adjustment'
      AND m.entity_id = ma.id
      AND m.reference IS DISTINCT FROM ma.reference
  `);

  async function resetSeq(seqName, table, prefix) {
    const { rows } = await client.query(
      `SELECT COALESCE(MAX(CAST(SUBSTRING(reference FROM ${prefix.length + 2}) AS INTEGER)), 0) AS mx
       FROM ${table} WHERE reference ~ $1`,
      [`^${prefix}-[0-9]+$`],
    );
    const mx = Number(rows[0]?.mx ?? 0);
    if (mx > 0) {
      await client.query(`SELECT setval('${seqName}', $1, true)`, [mx]);
    }
  }

  await resetSeq("opening_stock_ref_seq", "opening_stock_records", "OS");
  await resetSeq("stock_adjustment_ref_seq", "stock_adjustments", "ADJ");
  await resetSeq("material_opening_ref_seq", "material_opening_records", "MOS");
  await resetSeq("material_adjustment_ref_seq", "material_adjustments", "MAD");

  return stats;
}
