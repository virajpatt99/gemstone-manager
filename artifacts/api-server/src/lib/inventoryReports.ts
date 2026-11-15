import { sql, type SQL } from "drizzle-orm";
import { movementProductLabel } from "@workspace/jewellery-items";
import type { DateRange } from "./reportStats";
import type { InventoryReportFilters } from "./reportFilters";
import { roundWeight3 } from "./weightMath";

function tzDateCol(column: string): SQL {
  return sql.raw(`(${column} AT TIME ZONE 'Asia/Kolkata')::date`);
}

function movementDateWhere(range: DateRange | null, column = "m.created_at"): SQL {
  if (!range) return sql`TRUE`;
  return sql`${tzDateCol(column)} >= ${range.start}::date AND ${tzDateCol(column)} < ${range.endExclusive}::date`;
}

function purchaseDateWhere(range: DateRange | null, column = "p.purchase_date"): SQL {
  if (!range) return sql`TRUE`;
  return sql`${sql.raw(column)} >= ${range.start}::date AND ${sql.raw(column)} < ${range.endExclusive}::date`;
}

function metalFilter(filters: InventoryReportFilters, column: string): SQL {
  if (!filters.metal || filters.metal === "all") return sql`TRUE`;
  return sql`LOWER(${sql.raw(column)}) = ${filters.metal.toLowerCase()}`;
}

function purityFilter(filters: InventoryReportFilters, column: string): SQL {
  if (!filters.purity) return sql`TRUE`;
  return sql`${sql.raw(column)} ILIKE ${filters.purity}`;
}

function searchFilter(filters: InventoryReportFilters, ...columns: string[]): SQL {
  if (!filters.search) return sql`TRUE`;
  const term = `%${filters.search}%`;
  const parts = columns.map((c) => sql`${sql.raw(c)} ILIKE ${term}`);
  return sql`(${sql.join(parts, sql` OR `)})`;
}

export async function queryProductStock(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
  filters: InventoryReportFilters,
) {
  const inStock =
    filters.inStock === true
      ? sql`p.quantity > 0`
      : filters.inStock === false
        ? sql`p.quantity <= 0`
        : sql`TRUE`;
  const statusFilter = filters.status ? sql`p.status = ${filters.status}` : sql`TRUE`;

  const rows = await db.execute(sql`
    SELECT
      p.id,
      p.name,
      p.item_type_key,
      p.category,
      p.metal_type,
      p.purity,
      p.barcode,
      p.display_code,
      p.quantity,
      CAST(p.weight AS DECIMAL) AS weight_per_piece,
      ROUND(CAST(p.quantity AS DECIMAL) * CAST(p.weight AS DECIMAL), 3) AS total_weight,
      p.status,
      p.origin_type,
      p.source_material_lot_id,
      p.source_refinement_id,
      p.created_at,
      CASE
        WHEN p.quantity > 0
          AND NOT EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.product_id = p.id)
          AND NOT EXISTS (
            SELECT 1 FROM stock_movements sm2
            WHERE sm2.product_id = p.id AND sm2.movement_type = 'opening_stock'
          )
        THEN true ELSE false
      END AS opening_stock_manual,
      (
        SELECT sm3.movement_type FROM stock_movements sm3
        WHERE sm3.product_id = p.id
        ORDER BY sm3.created_at ASC, sm3.id ASC
        LIMIT 1
      ) AS first_movement_type
    FROM products p
    WHERE (p.origin_type IS NULL OR p.origin_type NOT IN ('bill_only', 'custom_order'))
      AND ${metalFilter(filters, "p.metal_type")}
      AND ${purityFilter(filters, "p.purity")}
      AND ${inStock}
      AND ${statusFilter}
      AND ${searchFilter(filters, "p.name", "p.barcode", "COALESCE(p.display_code, '')")}
    ORDER BY p.name ASC, p.id ASC
  `);
  return rows.rows as Record<string, unknown>[];
}

export async function queryMaterialStock(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
  filters: InventoryReportFilters,
) {
  const statusFilter = filters.status ? sql`msl.status = ${filters.status}` : sql`TRUE`;
  const rows = await db.execute(sql`
    SELECT
      msl.id,
      msl.material_name,
      msl.lot_code,
      COALESCE(NULLIF(TRIM(p.purchase_number), ''), NULLIF(TRIM(p.bill_number), '')) AS purchase_reference,
      p.purchase_number,
      p.bill_number,
      p.purchase_date,
      p.supplier_name AS seller_source,
      msl.metal_type,
      msl.purity,
      CAST(COALESCE(msl.original_net_weight, msl.remaining_net_weight, '0') AS DECIMAL) AS original_weight,
      CAST(COALESCE(msl.remaining_net_weight, '0') AS DECIMAL) AS remaining_weight,
      msl.status,
      msl.lot_origin,
      mr.refinement_number,
      msl.parent_material_lot_id,
      msl.created_at
    FROM material_stock_lots msl
    LEFT JOIN purchases p ON p.id = msl.purchase_id
    LEFT JOIN material_refinements mr ON mr.id = msl.source_refinement_id
    WHERE ${metalFilter(filters, "msl.metal_type")}
      AND ${purityFilter(filters, "msl.purity")}
      AND ${statusFilter}
      AND ${searchFilter(
        filters,
        "msl.material_name",
        "COALESCE(msl.lot_code, '')",
        "COALESCE(p.purchase_number, '')",
        "COALESCE(p.bill_number, '')",
        "COALESCE(p.supplier_name, '')",
      )}
    ORDER BY COALESCE(p.purchase_date, msl.created_at::date) DESC, msl.id DESC
  `);
  return rows.rows as Record<string, unknown>[];
}

export async function queryStockMovements(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
  filters: InventoryReportFilters,
  range: DateRange | null,
) {
  const typeFilter = filters.movementType
    ? sql`m.movement_type = ${filters.movementType}`
    : sql`TRUE`;

  const rows = await db.execute(sql`
    SELECT
      m.id,
      m.created_at,
      m.movement_type,
      m.reference,
      m.quantity_delta,
      m.quantity_before,
      m.quantity_after,
      CAST(p.weight AS DECIMAL) AS weight_per_piece,
      ROUND(CAST(m.quantity_delta AS DECIMAL) * CAST(p.weight AS DECIMAL), 3) AS movement_weight_grams,
      m.user_name,
      m.reason,
      m.product_label,
      m.variant_color AS movement_variant_color,
      p.name AS product_name_current,
      p.variant_color AS product_variant_color,
      p.barcode,
      p.display_code,
      p.metal_type,
      p.purity,
      parent.name AS parent_name,
      sale_line.description AS sale_description,
      sale_line.variant_color AS sale_variant_color,
      returned_sale.description AS returned_sale_description,
      returned_sale.variant_color AS returned_sale_variant_color,
      exchange_line.description AS exchange_description
    FROM stock_movements m
    INNER JOIN products p ON p.id = m.product_id
    LEFT JOIN products parent ON parent.id = p.parent_product_id
    LEFT JOIN LATERAL (
      SELECT
        COALESCE(NULLIF(TRIM(si.description), ''), NULLIF(TRIM(si.product_name), '')) AS description,
        si.variant_color
      FROM sale_items si
      WHERE m.entity_type = 'sale'
        AND si.sale_id = m.entity_id
        AND si.product_id = m.product_id
      ORDER BY si.id
      LIMIT 1
    ) sale_line ON TRUE
    LEFT JOIN LATERAL (
      SELECT eri.original_sale_item_id
      FROM exchange_returned_items eri
      WHERE m.movement_type = 'exchange_return'
        AND m.entity_type = 'exchange'
        AND eri.exchange_id = m.entity_id
        AND eri.product_id = m.product_id
      ORDER BY eri.id
      LIMIT 1
    ) returned ON TRUE
    LEFT JOIN sale_items returned_sale ON returned_sale.id = returned.original_sale_item_id
    LEFT JOIN LATERAL (
      SELECT er.description
      FROM exchange_replacement_items er
      WHERE m.movement_type = 'exchange_replacement'
        AND m.entity_type = 'exchange'
        AND er.exchange_id = m.entity_id
        AND er.product_id = m.product_id
      ORDER BY er.id
      LIMIT 1
    ) exchange_line ON TRUE
    WHERE ${movementDateWhere(range, "m.created_at")}
      AND ${typeFilter}
      AND ${metalFilter(filters, "p.metal_type")}
      AND ${searchFilter(
        filters,
        "p.name",
        "COALESCE(parent.name, '')",
        "COALESCE(p.variant_color, '')",
        "COALESCE(m.variant_color, '')",
        "COALESCE(m.product_label, '')",
        "COALESCE(p.barcode, '')",
        "COALESCE(parent.barcode, '')",
        "COALESCE(p.display_code, '')",
        "COALESCE(parent.display_code, '')",
        "COALESCE(m.reason, '')",
        "COALESCE(m.reference, '')",
        "COALESCE(sale_line.description, '')",
        "COALESCE(sale_line.variant_color, '')",
        "COALESCE(returned_sale.description, '')",
        "COALESCE(returned_sale.variant_color, '')",
        "COALESCE(exchange_line.description, '')",
        "(p.name || ' · ' || COALESCE(p.variant_color, ''))",
        "(COALESCE(parent.name, '') || ' · ' || COALESCE(p.variant_color, ''))",
        "(CASE WHEN COALESCE(m.reason, '') ILIKE 'Opening stock · %' THEN p.name || ' · ' || TRIM(SUBSTRING(m.reason FROM 'Opening stock · (.*)$')) ELSE '' END)",
      )}
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 2000
  `);
  return (rows.rows as Record<string, unknown>[]).map(presentStockMovement);
}

function textOf(row: Record<string, unknown>, key: string): string | null {
  const value = row[key];
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

/** Keep the report columns stable and show the historical variant name when one is known. */
function presentStockMovement(row: Record<string, unknown>): Record<string, unknown> {
  const label = movementProductLabel({
    productName: textOf(row, "product_name_current"),
    variantColor: textOf(row, "product_variant_color"),
    labelSnapshot: textOf(row, "product_label"),
    colorSnapshot: textOf(row, "movement_variant_color"),
    saleDescription: textOf(row, "sale_description") ?? textOf(row, "returned_sale_description"),
    saleVariantColor: textOf(row, "sale_variant_color") ?? textOf(row, "returned_sale_variant_color"),
    exchangeDescription: textOf(row, "exchange_description"),
    movementType: textOf(row, "movement_type"),
    reason: textOf(row, "reason"),
  });
  const {
    product_label: _productLabel,
    movement_variant_color: _movementColor,
    product_name_current: _currentName,
    product_variant_color: _currentColor,
    parent_name: _parentName,
    sale_description: _saleDescription,
    sale_variant_color: _saleColor,
    returned_sale_description: _returnedDescription,
    returned_sale_variant_color: _returnedColor,
    exchange_description: _exchangeDescription,
    ...rest
  } = row;
  return { ...rest, product_name: label.name };
}

export async function queryMaterialMovements(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
  filters: InventoryReportFilters,
  range: DateRange | null,
) {
  const typeFilter = filters.movementType
    ? sql`m.movement_type = ${filters.movementType}`
    : sql`TRUE`;

  const rows = await db.execute(sql`
    SELECT
      m.id,
      m.created_at,
      m.movement_type,
      m.reference,
      CAST(m.weight_delta AS DECIMAL) AS weight_delta,
      CAST(m.weight_before AS DECIMAL) AS weight_before,
      CAST(m.weight_after AS DECIMAL) AS weight_after,
      m.pcs_delta,
      m.user_name,
      m.reason,
      lot.material_name,
      lot.lot_code,
      lot.metal_type,
      lot.purity,
      COALESCE(NULLIF(TRIM(p.purchase_number), ''), NULLIF(TRIM(p.bill_number), '')) AS purchase_reference,
      p.purchase_number,
      p.bill_number
    FROM material_lot_movements m
    INNER JOIN material_stock_lots lot ON lot.id = m.material_lot_id
    LEFT JOIN purchases p ON p.id = lot.purchase_id
    WHERE ${movementDateWhere(range, "m.created_at")}
      AND ${typeFilter}
      AND ${metalFilter(filters, "lot.metal_type")}
      AND ${purityFilter(filters, "lot.purity")}
      AND ${searchFilter(
        filters,
        "lot.material_name",
        "COALESCE(lot.lot_code, '')",
        "m.reference",
        "p.bill_number",
        "COALESCE(p.purchase_number, '')",
      )}
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 2000
  `);
  return rows.rows as Record<string, unknown>[];
}

export async function queryPurchasesReport(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
  filters: InventoryReportFilters,
  range: DateRange | null,
) {
  const intakeFilter = filters.intakeType
    ? sql`pi.intake_type = ${filters.intakeType}`
    : sql`TRUE`;

  const rows = await db.execute(sql`
    SELECT
      p.id AS purchase_id,
      COALESCE(NULLIF(TRIM(p.purchase_number), ''), NULLIF(TRIM(p.bill_number), '')) AS purchase_reference,
      p.purchase_number,
      p.bill_number,
      p.purchase_date,
      p.supplier_name AS seller_source,
      p.supplier_mobile,
      pi.intake_type,
      pi.description AS item_description,
      pi.item_type_key,
      pi.metal_type,
      pi.purity,
      pi.pcs AS quantity,
      CAST(COALESCE(NULLIF(TRIM(pi.net_weight), ''), '0') AS DECIMAL) AS weight_per_piece,
      ROUND(
        pi.pcs * CAST(COALESCE(NULLIF(TRIM(pi.net_weight), ''), '0') AS DECIMAL),
        3
      ) AS total_weight,
      CAST(
        COALESCE(
          NULLIF(TRIM(pi.line_total), ''),
          NULLIF(TRIM(p.total_amount::text), '')
        ) AS DECIMAL
      ) AS line_amount,
      CAST(p.total_amount AS DECIMAL) AS purchase_total,
      CAST(p.amount_paid AS DECIMAL) AS amount_paid,
      CAST(p.remaining_amount AS DECIMAL) AS remaining_amount,
      p.status AS payment_status,
      (p.document_url IS NOT NULL AND TRIM(p.document_url) <> '') AS has_document
    FROM purchases p
    INNER JOIN purchase_items pi ON pi.purchase_id = p.id
    WHERE ${purchaseDateWhere(range, "p.purchase_date")}
      AND ${intakeFilter}
      AND ${metalFilter(filters, "pi.metal_type")}
      AND ${searchFilter(
        filters,
        "p.bill_number",
        "COALESCE(p.purchase_number, '')",
        "p.supplier_name",
        "pi.description",
      )}
    ORDER BY p.purchase_date DESC, p.id DESC, pi.id ASC
    LIMIT 2000
  `);
  return rows.rows as Record<string, unknown>[];
}

export async function queryPurchasePayables(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
  filters: InventoryReportFilters,
  range: DateRange | null,
) {
  const rows = await db.execute(sql`
    SELECT
      p.id,
      COALESCE(NULLIF(TRIM(p.purchase_number), ''), NULLIF(TRIM(p.bill_number), '')) AS purchase_reference,
      p.purchase_number,
      p.bill_number,
      p.purchase_date,
      p.supplier_name AS seller_source,
      CAST(p.total_amount AS DECIMAL) AS total_amount,
      CAST(p.amount_paid AS DECIMAL) AS amount_paid,
      CAST(p.remaining_amount AS DECIMAL) AS remaining_amount,
      p.status AS payment_status
    FROM purchases p
    WHERE CAST(p.remaining_amount AS DECIMAL) > 0
      AND ${purchaseDateWhere(range, "p.purchase_date")}
      AND ${searchFilter(filters, "p.bill_number", "COALESCE(p.purchase_number, '')", "p.supplier_name")}
    ORDER BY p.purchase_date DESC, p.id DESC
    LIMIT 1000
  `);
  return rows.rows as Record<string, unknown>[];
}

export async function queryRefinementsReport(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
  filters: InventoryReportFilters,
  range: DateRange | null,
) {
  const rows = await db.execute(sql`
    SELECT
      mr.id,
      mr.refinement_number,
      mr.created_at,
      src.material_name AS source_lot_name,
      src.id AS source_lot_id,
      CAST(COALESCE(mr.input_weight, '0') AS DECIMAL) AS input_weight,
      CAST(COALESCE(mr.output_weight, '0') AS DECIMAL) AS output_weight,
      CAST(COALESCE(mr.wastage_weight, '0') AS DECIMAL) AS wastage_weight,
      mr.input_purity,
      mr.output_purity,
      res.id AS resulting_lot_id,
      res.material_name AS resulting_lot_name,
      u.name AS processed_by_name,
      src.status AS source_status,
      CASE
        WHEN mr.input_weight IS NOT NULL AND mr.output_weight IS NOT NULL AND mr.wastage_weight IS NOT NULL
          AND ABS(
            CAST(mr.input_weight AS DECIMAL)
            - CAST(mr.output_weight AS DECIMAL)
            - CAST(mr.wastage_weight AS DECIMAL)
          ) > 0.001
        THEN true ELSE false
      END AS weight_discrepancy
    FROM material_refinements mr
    INNER JOIN material_stock_lots src ON src.id = mr.material_lot_id
    LEFT JOIN material_stock_lots res ON res.id = mr.resulting_material_lot_id
    LEFT JOIN users u ON u.id = mr.processed_by
    WHERE ${movementDateWhere(range, "mr.created_at")}
      AND ${metalFilter(filters, "COALESCE(mr.metal_type, src.metal_type)")}
      AND ${searchFilter(filters, "mr.refinement_number", "src.material_name")}
    ORDER BY mr.created_at DESC, mr.id DESC
    LIMIT 1000
  `);
  return rows.rows as Record<string, unknown>[];
}

export async function queryFinishedProductTrace(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
  filters: InventoryReportFilters,
  range: DateRange | null,
) {
  const rows = await db.execute(sql`
    SELECT
      p.id,
      p.name,
      p.barcode,
      p.quantity,
      CAST(p.weight AS DECIMAL) AS weight_per_piece,
      ROUND(CAST(p.quantity AS DECIMAL) * CAST(p.weight AS DECIMAL), 3) AS total_weight,
      p.source_material_lot_id,
      lot.material_name AS source_lot_name,
      p.source_refinement_id,
      mr.refinement_number,
      COALESCE(NULLIF(TRIM(pur.purchase_number), ''), NULLIF(TRIM(pur.bill_number), '')) AS purchase_reference,
      pur.purchase_number,
      pur.bill_number,
      pur.purchase_date,
      p.origin_type,
      p.created_at
    FROM products p
    LEFT JOIN material_stock_lots lot ON lot.id = p.source_material_lot_id
    LEFT JOIN material_refinements mr ON mr.id = p.source_refinement_id
    LEFT JOIN purchases pur ON pur.id = lot.purchase_id
    WHERE (p.source_material_lot_id IS NOT NULL OR p.origin_type IN ('material_lot', 'material_refinement'))
      AND ${movementDateWhere(range, "p.created_at")}
      AND ${metalFilter(filters, "p.metal_type")}
      AND ${searchFilter(filters, "p.name", "p.barcode", "lot.material_name", "mr.refinement_number")}
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT 1000
  `);
  return rows.rows as Record<string, unknown>[];
}

export async function queryExchangesReport(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
  filters: InventoryReportFilters,
  range: DateRange | null,
) {
  const rows = await db.execute(sql`
    SELECT
      e.id,
      e.exchange_number,
      e.exchange_date,
      e.status,
      e.original_value_used,
      e.replacement_value,
      e.difference_amount,
      e.difference_direction,
      e.customer_due_amount,
      c.name AS customer_name,
      c.mobile AS customer_mobile,
      s.id AS original_sale_id,
      CONCAT('SALE-', LPAD(s.id::text, 6, '0')) AS original_invoice,
      COALESCE(
        (SELECT json_agg(json_build_object(
          'product_name', rp.name,
          'quantity', eri.quantity,
          'weight', eri.weight,
          'exchange_value', eri.exchange_value
        ) ORDER BY eri.id)
        FROM exchange_returned_items eri
        LEFT JOIN products rp ON rp.id = eri.product_id
        WHERE eri.exchange_id = e.id),
        '[]'::json
      ) AS returned_items,
      COALESCE(
        (SELECT json_agg(json_build_object(
          'product_name', COALESCE(erpl.description, rp2.name),
          'quantity', erpl.quantity,
          'weight', erpl.weight,
          'line_total', erpl.line_total
        ) ORDER BY erpl.id)
        FROM exchange_replacement_items erpl
        LEFT JOIN products rp2 ON rp2.id = erpl.product_id
        WHERE erpl.exchange_id = e.id),
        '[]'::json
      ) AS replacement_items
    FROM exchanges e
    INNER JOIN customers c ON c.id = e.customer_id
    INNER JOIN sales s ON s.id = e.original_sale_id
    WHERE ${purchaseDateWhere(range, "e.exchange_date")}
      AND ${searchFilter(filters, "e.exchange_number", "c.name", "c.mobile")}
    ORDER BY e.exchange_date DESC, e.id DESC
    LIMIT 1000
  `);
  return rows.rows as Record<string, unknown>[];
}

export async function queryInventorySummary(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
) {
  const [productRow, materialRow, payableRow, movementRow] = await Promise.all([
    db.execute(sql`
      SELECT
        COUNT(*) FILTER (
          WHERE quantity > 0
            AND (origin_type IS NULL OR origin_type NOT IN ('bill_only', 'custom_order'))
        )::int AS products_in_stock,
        COALESCE(SUM(quantity) FILTER (
          WHERE quantity > 0
            AND (origin_type IS NULL OR origin_type NOT IN ('bill_only', 'custom_order'))
        ), 0)::int AS total_pieces,
        COALESCE(SUM(quantity * CAST(weight AS DECIMAL)) FILTER (
          WHERE origin_type IS NULL OR origin_type NOT IN ('bill_only', 'custom_order')
        ), 0) AS total_product_weight
      FROM products
    `),
    db.execute(sql`
      SELECT COALESCE(SUM(CAST(remaining_net_weight AS DECIMAL)), 0) AS total_material_weight
      FROM material_stock_lots
      WHERE status IN ('available', 'partially_consumed')
        AND CAST(COALESCE(remaining_net_weight, '0') AS DECIMAL) > 0
    `),
    db.execute(sql`
      SELECT COALESCE(SUM(CAST(remaining_amount AS DECIMAL)), 0) AS pending_purchase_balance
      FROM purchases
      WHERE CAST(remaining_amount AS DECIMAL) > 0
    `),
    db.execute(sql`
      SELECT COUNT(*)::int AS recent_stock_movements
      FROM stock_movements
      WHERE created_at >= NOW() - INTERVAL '7 days'
    `),
  ]);

  const p = productRow.rows[0] as Record<string, unknown>;
  const m = materialRow.rows[0] as Record<string, unknown>;
  const pay = payableRow.rows[0] as Record<string, unknown>;
  const mov = movementRow.rows[0] as Record<string, unknown>;

  return {
    productsInStock: Number(p?.products_in_stock ?? 0),
    totalPiecesInStock: Number(p?.total_pieces ?? 0),
    totalProductWeight: roundWeight3(parseFloat(String(p?.total_product_weight ?? 0))),
    totalMaterialWeightAvailable: roundWeight3(parseFloat(String(m?.total_material_weight ?? 0))),
    pendingPurchaseBalance: parseFloat(String(pay?.pending_purchase_balance ?? 0)),
    recentStockMovements: Number(mov?.recent_stock_movements ?? 0),
  };
}

export async function queryReconciliation(
  db: { execute: (q: SQL) => Promise<{ rows: unknown[] }> },
) {
  const [productRows, materialRows] = await Promise.all([
    db.execute(sql`
      SELECT
        p.id AS product_id,
        p.name AS product_name,
        p.barcode,
        p.quantity AS current_quantity,
        lm.quantity_after AS last_ledger_quantity,
        p.quantity > 0 AND lm.product_id IS NULL AS opening_stock_manual,
        lm.product_id IS NOT NULL AND p.quantity <> lm.quantity_after AS quantity_mismatch
      FROM products p
      LEFT JOIN LATERAL (
        SELECT sm.product_id, sm.quantity_after
        FROM stock_movements sm
        WHERE sm.product_id = p.id
        ORDER BY sm.created_at DESC, sm.id DESC
        LIMIT 1
      ) lm ON true
      WHERE (p.quantity > 0 AND lm.product_id IS NULL)
         OR (lm.product_id IS NOT NULL AND p.quantity <> lm.quantity_after)
      ORDER BY p.id
      LIMIT 200
    `),
    db.execute(sql`
      SELECT
        lot.id AS material_lot_id,
        lot.material_name,
        CAST(lot.remaining_net_weight AS DECIMAL) AS current_remaining,
        CAST(lm.weight_after AS DECIMAL) AS last_ledger_remaining,
        lm.material_lot_id IS NOT NULL
          AND ABS(CAST(lot.remaining_net_weight AS DECIMAL) - CAST(lm.weight_after AS DECIMAL)) > 0.001
          AS weight_mismatch
      FROM material_stock_lots lot
      LEFT JOIN LATERAL (
        SELECT m.material_lot_id, m.weight_after
        FROM material_lot_movements m
        WHERE m.material_lot_id = lot.id
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1
      ) lm ON true
      WHERE (
        lm.material_lot_id IS NOT NULL
        AND ABS(CAST(lot.remaining_net_weight AS DECIMAL) - CAST(lm.weight_after AS DECIMAL)) > 0.001
      )
      OR (
        CAST(COALESCE(lot.remaining_net_weight, '0') AS DECIMAL) > 0
        AND lm.material_lot_id IS NULL
      )
      ORDER BY lot.id
      LIMIT 200
    `),
  ]);

  return {
    products: productRows.rows as Record<string, unknown>[],
    materialLots: materialRows.rows as Record<string, unknown>[],
  };
}
