/**
 * Discover rows referencing in-scope products/customers/sales that are NOT on the approved allowlist.
 * Orphan purchase/material IDs are never treated as blockers when referenced only from preserved chain.
 */

const PRESERVED_ORPHAN = {
  purchases: new Set([442]),
  purchase_items: new Set([462]),
  purchase_payments: new Set([368]),
  material_stock_lots: new Set([421]),
  material_lot_movements: new Set([457]),
};

function arr(ids) {
  return Array.isArray(ids) ? ids : [];
}

function notInAllowlist(foundIds, allowedIds) {
  const allow = new Set(arr(allowedIds));
  return foundIds.filter((id) => !allow.has(id));
}

async function tableExists(client, table) {
  const { rows } = await client.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1 LIMIT 1`,
    [table],
  );
  return rows.length > 0;
}

async function idsFromQuery(client, sql, params) {
  const { rows } = await client.query(sql, params);
  return rows.map((r) => r.id);
}

/**
 * @returns {{ blockers: Array<{ check: string, ids: number[] }>, ok: boolean }}
 */
export async function discoverUnexpectedDependencies(client, allowlist) {
  const productIds = arr(allowlist.products);
  const customerIds = arr(allowlist.customers);
  const saleIds = arr(allowlist.sales);
  const blockers = [];

  if (!productIds.length && !customerIds.length) {
    return { blockers: [{ check: "empty_allowlist", ids: [] }], ok: false };
  }

  const checks = [];

  if (productIds.length) {
    checks.push([
      "sale_items_by_product",
      `SELECT id FROM sale_items WHERE product_id = ANY($1::int[])`,
      [productIds],
      arr(allowlist.sale_items),
    ]);
    checks.push([
      "stock_movements_by_product",
      `SELECT id FROM stock_movements WHERE product_id = ANY($1::int[])`,
      [productIds],
      arr(allowlist.stock_movements),
    ]);
    checks.push([
      "stock_adjustments_by_product",
      `SELECT id FROM stock_adjustments WHERE product_id = ANY($1::int[])`,
      [productIds],
      arr(allowlist.stock_adjustments),
    ]);
    checks.push([
      "opening_stock_by_product",
      `SELECT id FROM opening_stock_records WHERE product_id = ANY($1::int[])`,
      [productIds],
      arr(allowlist.opening_stock_records),
    ]);
    checks.push([
      "product_images_by_product",
      `SELECT id FROM product_images WHERE product_id = ANY($1::int[])`,
      [productIds],
      arr(allowlist.product_images),
    ]);
    checks.push([
      "purchase_items_by_product",
      `SELECT id FROM purchase_items WHERE product_id = ANY($1::int[])`,
      [productIds],
      arr(allowlist.purchase_items),
    ]);
    checks.push([
      "material_lot_movements_entity_product",
      `SELECT id FROM material_lot_movements WHERE entity_type = 'product' AND entity_id = ANY($1::int[])`,
      [productIds],
      arr(allowlist.material_lot_movements),
    ]);
    if (await tableExists(client, "material_refinements")) {
      checks.push([
        "material_refinements_resulting_product",
        `SELECT id FROM material_refinements WHERE resulting_product_id = ANY($1::int[])`,
        [productIds],
        [],
      ]);
    }
    if (await tableExists(client, "exchange_returned_items")) {
      checks.push([
        "exchange_returned_items",
        `SELECT id FROM exchange_returned_items WHERE product_id = ANY($1::int[])`,
        [productIds],
        [],
      ]);
    }
    if (await tableExists(client, "exchange_replacement_items")) {
      checks.push([
        "exchange_replacement_items",
        `SELECT id FROM exchange_replacement_items WHERE product_id = ANY($1::int[])`,
        [productIds],
        [],
      ]);
    }
    if (await tableExists(client, "jewellery_items")) {
      checks.push([
        "jewellery_items",
        `SELECT id FROM jewellery_items WHERE product_id = ANY($1::int[])`,
        [productIds],
        [],
      ]);
    }
  }

  if (saleIds.length) {
    checks.push([
      "sale_items_by_sale",
      `SELECT id FROM sale_items WHERE sale_id = ANY($1::int[])`,
      [saleIds],
      arr(allowlist.sale_items),
    ]);
    checks.push([
      "payments_by_sale",
      `SELECT id FROM payments WHERE sale_id = ANY($1::int[])`,
      [saleIds],
      arr(allowlist.payments),
    ]);
    if (await tableExists(client, "exchanges")) {
      checks.push([
        "exchanges_by_sale",
        `SELECT id FROM exchanges WHERE original_sale_id = ANY($1::int[])`,
        [saleIds],
        arr(allowlist.exchanges),
      ]);
    }
  }

  if (customerIds.length) {
    checks.push([
      "sales_by_customer",
      `SELECT id FROM sales WHERE customer_id = ANY($1::int[])`,
      [customerIds],
      saleIds,
    ]);
    if (await tableExists(client, "exchanges")) {
      checks.push([
        "exchanges_by_customer",
        `SELECT id FROM exchanges WHERE customer_id = ANY($1::int[])`,
        [customerIds],
        arr(allowlist.exchanges),
      ]);
    }
  }

  for (const [label, sql, params, allowed] of checks) {
    const found = await idsFromQuery(client, sql, params);
    const extra = notInAllowlist(found, allowed);
    if (extra.length) {
      blockers.push({ check: label, ids: extra });
    }
  }

  // Preserved orphan chain must remain when not deleting it
  for (const [table, ids] of Object.entries(PRESERVED_ORPHAN)) {
    if (!(await tableExists(client, table))) continue;
    for (const id of ids) {
      const { rows } = await client.query(`SELECT id FROM ${table} WHERE id = $1`, [id]);
      if (rows.length !== 1) {
        blockers.push({ check: `preserved_orphan_missing_${table}`, ids: [id] });
      }
    }
  }

  // Allowlist must not accidentally include orphan IDs
  for (const [table, preservedSet] of Object.entries(PRESERVED_ORPHAN)) {
    const inAllow = arr(allowlist[table]).filter((id) => preservedSet.has(id));
    if (inAllow.length) {
      blockers.push({ check: `orphan_ids_in_allowlist_${table}`, ids: inAllow });
    }
  }

  return { blockers, ok: blockers.length === 0 };
}

export { PRESERVED_ORPHAN };
