import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { logger } from "./logger";

async function runSchemaStep(step: string, query: ReturnType<typeof sql>): Promise<void> {
  try {
    await db.execute(query);
  } catch (err) {
    logger.error({ err, step }, "Startup schema initialization failed");
    throw err;
  }
}

/** Ordered idempotent startup DDL — must complete before HTTP listener starts. */
export async function initializeSchema(): Promise<void> {
  logger.info("Starting schema initialization");
  await runSchemaStep("step_1", sql`
  CREATE TABLE IF NOT EXISTS "session" (
    "sid" varchar NOT NULL,
    "sess" json NOT NULL,
    "expire" timestamp(6) NOT NULL,
    CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
  )
`);
  await runSchemaStep("step_2", sql`CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire")`);
  await runSchemaStep("step_3", sql`ALTER TABLE historical_bills ADD COLUMN IF NOT EXISTS bill_type TEXT DEFAULT 'sales'`);
  await runSchemaStep("step_4", sql`ALTER TABLE historical_bills ADD COLUMN IF NOT EXISTS metal_type TEXT DEFAULT 'gold'`);
  await runSchemaStep("step_5", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cash'`);
  await runSchemaStep("step_6", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS metal_rate TEXT`);
  await runSchemaStep("step_7", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS metal_value TEXT`);
  await runSchemaStep("step_8", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS making_charge_amount TEXT`);
  await runSchemaStep("step_9", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS making_charge_type TEXT DEFAULT 'fixed'`);
  await runSchemaStep("step_10", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS making_charge_value TEXT`);
  await runSchemaStep("step_11", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS gst_amount TEXT`);
  await runSchemaStep("step_12", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS sold_by INTEGER`);
  await runSchemaStep("step_13", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS bill_photo_url TEXT`);
  await runSchemaStep("step_14", sql`
  DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'sale_status' AND e.enumlabel = 'voided'
    ) THEN
      ALTER TYPE sale_status ADD VALUE 'voided';
    END IF;
  END $$;
`);
  await runSchemaStep("step_15", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ`);
  await runSchemaStep("step_16", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS voided_by INTEGER`);
  await runSchemaStep("step_17", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS void_reason TEXT`);
  await runSchemaStep("step_18", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode TEXT`);
  await runSchemaStep("step_19", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS metal_type TEXT DEFAULT 'gold'`);
  await runSchemaStep("step_20", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS gross_weight TEXT`);
  await runSchemaStep("step_21", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS making_charge TEXT DEFAULT '0'`);
  await runSchemaStep("step_22", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS making_charge_type TEXT DEFAULT 'fixed'`);
  await runSchemaStep("step_23", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'in_stock'`);
  await runSchemaStep("step_24", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS item_type_key TEXT`);
  await runSchemaStep("step_25", sql`ALTER TABLE products ALTER COLUMN category DROP NOT NULL`);
  await runSchemaStep("step_26", sql`
  CREATE TABLE IF NOT EXISTS purchases (
    id serial PRIMARY KEY,
    bill_number text,
    purchase_date date NOT NULL,
    supplier_name text NOT NULL,
    supplier_mobile text,
    supplier_address text,
    supplier_city text,
    total_amount numeric(12,2) NOT NULL,
    gst_amount numeric(12,2),
    amount_paid numeric(12,2) NOT NULL DEFAULT 0,
    remaining_amount numeric(12,2) NOT NULL,
    status text NOT NULL DEFAULT 'pending',
    payment_method text DEFAULT 'cash',
    notes text,
    document_url text,
    recorded_by integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )
`);
  await runSchemaStep("step_27", sql`
  CREATE TABLE IF NOT EXISTS purchase_items (
    id serial PRIMARY KEY,
    purchase_id integer NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
    product_id integer NOT NULL REFERENCES products(id),
    pcs integer NOT NULL DEFAULT 1,
    gross_weight text,
    net_weight text,
    purity text,
    metal_type text DEFAULT 'gold',
    metal_rate text,
    metal_value text,
    making_charge_type text DEFAULT 'fixed',
    making_charge_value text,
    making_charge_amount text,
    gst_amount text,
    line_total text,
    description text,
    created_at timestamptz NOT NULL DEFAULT now()
  )
`);
  await runSchemaStep("step_28", sql`
  CREATE TABLE IF NOT EXISTS purchase_payments (
    id serial PRIMARY KEY,
    purchase_id integer NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
    amount numeric(12,2) NOT NULL,
    payment_date date NOT NULL,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now()
  )
`);
  await runSchemaStep("step_29", sql`
  ALTER TABLE purchase_items ADD COLUMN IF NOT EXISTS intake_type TEXT
`);
  await runSchemaStep("step_30", sql`
  ALTER TABLE purchase_items ADD COLUMN IF NOT EXISTS item_type_key TEXT
`);
  await runSchemaStep("step_31", sql`
  UPDATE purchase_items SET intake_type = 'finished' WHERE intake_type IS NULL AND product_id IS NOT NULL
`);
  await runSchemaStep("step_32", sql`
  UPDATE purchase_items SET intake_type = 'material' WHERE intake_type IS NULL
`);
  await runSchemaStep("step_33", sql`
  ALTER TABLE purchase_items ALTER COLUMN intake_type SET DEFAULT 'material'
`);
  await runSchemaStep("step_34", sql`
  ALTER TABLE purchase_items ALTER COLUMN product_id DROP NOT NULL
`);
  await runSchemaStep("step_35", sql`
  CREATE TABLE IF NOT EXISTS material_stock_lots (
    id serial PRIMARY KEY,
    purchase_id integer NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
    purchase_item_id integer NOT NULL REFERENCES purchase_items(id) ON DELETE CASCADE,
    material_name text NOT NULL,
    item_type_key text,
    metal_type text NOT NULL DEFAULT 'gold',
    purity text,
    gross_weight text,
    net_weight text,
    pcs integer NOT NULL DEFAULT 1,
    cost_basis numeric(12,2),
    status text NOT NULL DEFAULT 'available',
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )
`);
  await runSchemaStep("step_36", sql`
  CREATE INDEX IF NOT EXISTS idx_material_stock_lots_metal ON material_stock_lots(metal_type)
`);
  await runSchemaStep("step_37", sql`
  CREATE INDEX IF NOT EXISTS idx_material_stock_lots_status ON material_stock_lots(status)
`);
  await runSchemaStep("step_38", sql`
  CREATE INDEX IF NOT EXISTS idx_material_stock_lots_purchase ON material_stock_lots(purchase_id)
`);
  await runSchemaStep("step_39", sql`
  CREATE TABLE IF NOT EXISTS material_refinements (
    id serial PRIMARY KEY,
    refinement_number text NOT NULL,
    material_lot_id integer NOT NULL REFERENCES material_stock_lots(id) ON DELETE CASCADE,
    purchase_id integer NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
    purchase_item_id integer NOT NULL REFERENCES purchase_items(id) ON DELETE CASCADE,
    processed_by integer REFERENCES users(id) ON DELETE SET NULL,
    notes text,
    resulting_material_lot_id integer,
    resulting_product_id integer REFERENCES products(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )
`);
  await runSchemaStep("step_40", sql`
  ALTER TABLE material_refinements ADD COLUMN IF NOT EXISTS resulting_product_id integer REFERENCES products(id) ON DELETE SET NULL
`);
  await runSchemaStep("step_41", sql`
  CREATE UNIQUE INDEX IF NOT EXISTS material_refinements_resulting_product_unique
  ON material_refinements (resulting_product_id) WHERE resulting_product_id IS NOT NULL
`);
  await runSchemaStep("step_42", sql`
  ALTER TABLE products ADD COLUMN IF NOT EXISTS source_material_lot_id integer REFERENCES material_stock_lots(id) ON DELETE SET NULL
`);
  await runSchemaStep("step_43", sql`
  ALTER TABLE products ADD COLUMN IF NOT EXISTS source_refinement_id integer REFERENCES material_refinements(id) ON DELETE SET NULL
`);
  await runSchemaStep("step_44", sql`
  ALTER TABLE products ADD COLUMN IF NOT EXISTS source_purchase_item_id integer REFERENCES purchase_items(id) ON DELETE SET NULL
`);
  await runSchemaStep("step_45", sql`
  ALTER TABLE products ADD COLUMN IF NOT EXISTS origin_type text
`);
  // A material lot can yield several finished products, so this index must never be (re)created.
  await runSchemaStep("step_46", sql`
  DROP INDEX IF EXISTS products_source_material_lot_unique
`);
  await runSchemaStep("step_47", sql`
  CREATE UNIQUE INDEX IF NOT EXISTS material_refinements_number_unique
  ON material_refinements (refinement_number)
`);
  await runSchemaStep("step_48", sql`
  CREATE INDEX IF NOT EXISTS idx_material_refinements_lot ON material_refinements(material_lot_id)
`);
  await runSchemaStep("step_49", sql`
  CREATE SEQUENCE IF NOT EXISTS refinement_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1
`);
  await runSchemaStep("step_50", sql`
  SELECT setval(
    'refinement_number_seq',
    GREATEST(
      (SELECT COALESCE(last_value, 1) FROM refinement_number_seq),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(refinement_number FROM 5) AS INTEGER))
        FROM material_refinements
        WHERE refinement_number ~ '^REF-[0-9]+$'
      ), 0)
    ),
    true
  )
`);
  await runSchemaStep("step_51", sql`
  ALTER TABLE material_stock_lots ADD COLUMN IF NOT EXISTS lot_origin text NOT NULL DEFAULT 'purchase'
`);
  await runSchemaStep("step_52", sql`
  ALTER TABLE material_stock_lots ADD COLUMN IF NOT EXISTS parent_material_lot_id integer
`);
  await runSchemaStep("step_53", sql`
  ALTER TABLE material_stock_lots ADD COLUMN IF NOT EXISTS source_refinement_id integer
`);
  await runSchemaStep("step_54", sql`
  ALTER TABLE material_stock_lots ADD COLUMN IF NOT EXISTS remaining_net_weight numeric(10,3)
`);
  await runSchemaStep("step_55", sql`
  ALTER TABLE material_stock_lots ADD COLUMN IF NOT EXISTS original_net_weight numeric(10,3)
`);
  await runSchemaStep("step_56", sql`
  UPDATE material_stock_lots
  SET remaining_net_weight = ROUND(CAST(NULLIF(TRIM(net_weight), '') AS numeric), 3)
  WHERE remaining_net_weight IS NULL
    AND net_weight IS NOT NULL
    AND TRIM(net_weight) ~ '^[0-9]+(\\.[0-9]+)?$'
`);
  await runSchemaStep("step_57", sql`
  UPDATE material_stock_lots SET remaining_net_weight = 0 WHERE remaining_net_weight IS NULL
`);
  await runSchemaStep("step_58", sql`
  UPDATE material_stock_lots SET remaining_net_weight = 0 WHERE status = 'consumed'
`);
  await runSchemaStep("step_59", sql`
  UPDATE material_stock_lots
  SET original_net_weight = ROUND(CAST(NULLIF(TRIM(net_weight), '') AS numeric), 3)
  WHERE original_net_weight IS NULL
    AND net_weight IS NOT NULL
    AND TRIM(net_weight) ~ '^[0-9]+(\\.[0-9]+)?$'
`);
  await runSchemaStep("step_60", sql`
  UPDATE material_stock_lots SET original_net_weight = remaining_net_weight WHERE original_net_weight IS NULL
`);
  await runSchemaStep("step_61", sql`
  ALTER TABLE material_stock_lots ALTER COLUMN remaining_net_weight SET DEFAULT 0
`);
  await runSchemaStep("step_62", sql`
  ALTER TABLE material_stock_lots ALTER COLUMN remaining_net_weight SET NOT NULL
`);
  await runSchemaStep("step_63", sql`
  ALTER TABLE material_refinements ADD COLUMN IF NOT EXISTS input_weight numeric(10,3)
`);
  await runSchemaStep("step_64", sql`
  ALTER TABLE material_refinements ADD COLUMN IF NOT EXISTS output_weight numeric(10,3)
`);
  await runSchemaStep("step_65", sql`
  ALTER TABLE material_refinements ADD COLUMN IF NOT EXISTS wastage_weight numeric(10,3)
`);
  await runSchemaStep("step_66", sql`
  ALTER TABLE material_refinements ADD COLUMN IF NOT EXISTS input_purity text
`);
  await runSchemaStep("step_67", sql`
  ALTER TABLE material_refinements ADD COLUMN IF NOT EXISTS output_purity text
`);
  await runSchemaStep("step_68", sql`
  ALTER TABLE material_refinements ADD COLUMN IF NOT EXISTS metal_type text DEFAULT 'gold'
`);
  await runSchemaStep("step_69", sql`
  DROP INDEX IF EXISTS products_source_material_lot_unique
`);
  await runSchemaStep("step_70", sql`
  CREATE UNIQUE INDEX IF NOT EXISTS material_refinements_resulting_lot_unique
  ON material_refinements (resulting_material_lot_id) WHERE resulting_material_lot_id IS NOT NULL
`);
  await runSchemaStep("step_71", sql`
  CREATE INDEX IF NOT EXISTS idx_material_stock_lots_parent ON material_stock_lots (parent_material_lot_id)
`);
  await runSchemaStep("step_72", sql`
  CREATE INDEX IF NOT EXISTS idx_material_stock_lots_source_refinement ON material_stock_lots (source_refinement_id)
`);
  await runSchemaStep("step_73", sql`
  CREATE INDEX IF NOT EXISTS idx_material_stock_lots_origin_status ON material_stock_lots (lot_origin, status)
`);
  await runSchemaStep("step_74", sql`
  CREATE TABLE IF NOT EXISTS exchanges (
    id serial PRIMARY KEY,
    exchange_number text,
    original_sale_id integer NOT NULL REFERENCES sales(id),
    customer_id integer NOT NULL REFERENCES customers(id),
    exchange_date date NOT NULL,
    status text NOT NULL DEFAULT 'draft',
    reason text,
    notes text,
    original_value_used numeric(12,2) NOT NULL DEFAULT 0,
    replacement_value numeric(12,2) NOT NULL DEFAULT 0,
    difference_amount numeric(12,2) NOT NULL DEFAULT 0,
    difference_direction text NOT NULL DEFAULT 'even',
    customer_due_amount numeric(12,2) NOT NULL DEFAULT 0,
    owner_exception_used boolean NOT NULL DEFAULT false,
    approved_by integer,
    confirmed_by integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )
`);
  await runSchemaStep("step_75", sql`
  CREATE UNIQUE INDEX IF NOT EXISTS exchanges_exchange_number_unique
  ON exchanges (exchange_number) WHERE exchange_number IS NOT NULL
`);
  await runSchemaStep("step_76", sql`
  CREATE SEQUENCE IF NOT EXISTS exchange_number_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1
`);
  await runSchemaStep("step_77", sql`
  SELECT setval(
    'exchange_number_seq',
    GREATEST(
      (SELECT COALESCE(last_value, 1) FROM exchange_number_seq),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(exchange_number FROM 8) AS INTEGER))
        FROM exchanges
        WHERE exchange_number ~ '^MLJ-EX-[0-9]+$'
      ), 0) + 1
    ),
    false
  )
`);
  await runSchemaStep("step_78", sql`
  CREATE TABLE IF NOT EXISTS exchange_returned_items (
    id serial PRIMARY KEY,
    exchange_id integer NOT NULL REFERENCES exchanges(id) ON DELETE CASCADE,
    original_sale_item_id integer,
    product_id integer NOT NULL REFERENCES products(id),
    metal_type text NOT NULL DEFAULT 'gold',
    quantity integer NOT NULL DEFAULT 1,
    weight text,
    exchange_value numeric(12,2) NOT NULL DEFAULT 0,
    eligibility_confirmed boolean NOT NULL DEFAULT false,
    eligibility_notes text,
    notes text
  )
`);
  await runSchemaStep("step_79", sql`
  CREATE TABLE IF NOT EXISTS exchange_replacement_items (
    id serial PRIMARY KEY,
    exchange_id integer NOT NULL REFERENCES exchanges(id) ON DELETE CASCADE,
    product_id integer REFERENCES products(id),
    metal_type text NOT NULL DEFAULT 'gold',
    quantity integer NOT NULL DEFAULT 1,
    weight text,
    purity text,
    description text,
    metal_rate text,
    metal_value text,
    making_charge_type text DEFAULT 'percentage',
    making_charge_value text,
    making_charge_amount text,
    taxable_value text,
    gst_amount text,
    line_total text,
    notes text
  )
`);
  await runSchemaStep("step_80", sql`
  CREATE TABLE IF NOT EXISTS stock_movements (
    id serial PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    movement_type text NOT NULL,
    entity_type text NOT NULL,
    entity_id integer NOT NULL,
    product_id integer NOT NULL REFERENCES products(id),
    quantity_delta integer NOT NULL,
    quantity_before integer NOT NULL,
    quantity_after integer NOT NULL,
    reference text,
    user_id integer,
    user_name text,
    reason text,
    metadata jsonb
  )
`);
  await runSchemaStep("step_81", sql`
  CREATE INDEX IF NOT EXISTS idx_stock_movements_product_created
  ON stock_movements (product_id, created_at)
`);
  await runSchemaStep("step_82", sql`
  CREATE INDEX IF NOT EXISTS idx_stock_movements_entity
  ON stock_movements (entity_type, entity_id)
`);
  await runSchemaStep("step_83", sql`
  CREATE TABLE IF NOT EXISTS material_lot_movements (
    id serial PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    movement_type text NOT NULL,
    entity_type text NOT NULL,
    entity_id integer NOT NULL,
    material_lot_id integer NOT NULL REFERENCES material_stock_lots(id),
    weight_delta numeric(12,3) NOT NULL,
    weight_before numeric(12,3) NOT NULL,
    weight_after numeric(12,3) NOT NULL,
    pcs_delta integer,
    reference text,
    user_id integer,
    user_name text,
    reason text,
    metadata jsonb
  )
`);
  await runSchemaStep("step_84", sql`
  CREATE INDEX IF NOT EXISTS idx_material_lot_movements_lot_created
  ON material_lot_movements (material_lot_id, created_at)
`);
  await runSchemaStep("step_85", sql`
  CREATE INDEX IF NOT EXISTS idx_material_lot_movements_entity
  ON material_lot_movements (entity_type, entity_id)
`);
  await runSchemaStep("step_86", sql`
  CREATE TABLE IF NOT EXISTS opening_stock_records (
    id serial PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity integer NOT NULL,
    effective_date date NOT NULL,
    reason text NOT NULL,
    reference text NOT NULL UNIQUE,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb
  )
`);
  await runSchemaStep("step_87", sql`
  CREATE TABLE IF NOT EXISTS stock_adjustments (
    id serial PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    system_quantity integer NOT NULL,
    physical_count integer NOT NULL,
    adjustment_delta integer NOT NULL,
    quantity_after integer NOT NULL,
    reason text NOT NULL,
    reference text NOT NULL UNIQUE,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb
  )
`);
  await runSchemaStep("step_88", sql`
  CREATE TABLE IF NOT EXISTS material_opening_records (
    id serial PRIMARY KEY,
    material_lot_id integer NOT NULL REFERENCES material_stock_lots(id) ON DELETE RESTRICT,
    opening_weight numeric(10,3) NOT NULL,
    reason text NOT NULL,
    reference text NOT NULL UNIQUE,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb
  )
`);
  await runSchemaStep("step_89", sql`
  CREATE TABLE IF NOT EXISTS material_adjustments (
    id serial PRIMARY KEY,
    material_lot_id integer NOT NULL REFERENCES material_stock_lots(id) ON DELETE RESTRICT,
    system_weight numeric(10,3) NOT NULL,
    physical_weight numeric(10,3) NOT NULL,
    adjustment_delta numeric(10,3) NOT NULL,
    remaining_after numeric(10,3) NOT NULL,
    reason text NOT NULL,
    reference text NOT NULL UNIQUE,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb
  )
`);
  await runSchemaStep("step_90", sql`
  ALTER TABLE material_stock_lots ALTER COLUMN purchase_id DROP NOT NULL
`);
  await runSchemaStep("step_91", sql`
  ALTER TABLE material_stock_lots ALTER COLUMN purchase_item_id DROP NOT NULL
`);
  await runSchemaStep("step_92", sql`
  ALTER TABLE material_refinements ALTER COLUMN purchase_id DROP NOT NULL
`);
  await runSchemaStep("step_93", sql`
  ALTER TABLE material_refinements ALTER COLUMN purchase_item_id DROP NOT NULL
`);
  await runSchemaStep("step_94", sql`
  CREATE SEQUENCE IF NOT EXISTS opening_stock_ref_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1
`);
  await runSchemaStep("step_95", sql`
  CREATE SEQUENCE IF NOT EXISTS stock_adjustment_ref_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1
`);
  await runSchemaStep("step_96", sql`
  CREATE SEQUENCE IF NOT EXISTS material_opening_ref_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1
`);
  await runSchemaStep("step_97", sql`
  CREATE SEQUENCE IF NOT EXISTS material_adjustment_ref_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1
`);
  await runSchemaStep("step_98", sql`
  SELECT setval(
    'opening_stock_ref_seq',
    GREATEST(
      (SELECT COALESCE(last_value, 1) FROM opening_stock_ref_seq),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(reference FROM 4) AS INTEGER))
        FROM opening_stock_records
        WHERE reference ~ '^OS-[0-9]+$'
      ), 0)
    ),
    true
  )
`);
  await runSchemaStep("step_99", sql`
  SELECT setval(
    'stock_adjustment_ref_seq',
    GREATEST(
      (SELECT COALESCE(last_value, 1) FROM stock_adjustment_ref_seq),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(reference FROM 5) AS INTEGER))
        FROM stock_adjustments
        WHERE reference ~ '^ADJ-[0-9]+$'
      ), 0)
    ),
    true
  )
`);
  await runSchemaStep("step_100", sql`
  SELECT setval(
    'material_opening_ref_seq',
    GREATEST(
      (SELECT COALESCE(last_value, 1) FROM material_opening_ref_seq),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(reference FROM 5) AS INTEGER))
        FROM material_opening_records
        WHERE reference ~ '^MOS-[0-9]+$'
      ), 0)
    ),
    true
  )
`);
  await runSchemaStep("step_101", sql`
  SELECT setval(
    'material_adjustment_ref_seq',
    GREATEST(
      (SELECT COALESCE(last_value, 1) FROM material_adjustment_ref_seq),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(reference FROM 5) AS INTEGER))
        FROM material_adjustments
        WHERE reference ~ '^MAD-[0-9]+$'
      ), 0)
    ),
    true
  )
`);
  await runSchemaStep("step_102", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS idempotency_key TEXT`);
  await runSchemaStep("step_103", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS sales_idempotency_key_unique
    ON sales (idempotency_key) WHERE idempotency_key IS NOT NULL
  `);

  const duplicateBarcodes = await db.execute(sql`
    SELECT barcode, COUNT(*)::int AS cnt, array_agg(id ORDER BY id) AS product_ids
    FROM products
    WHERE barcode IS NOT NULL AND TRIM(barcode) <> ''
    GROUP BY barcode
    HAVING COUNT(*) > 1
  `);
  if (duplicateBarcodes.rows.length > 0) {
    const summary = duplicateBarcodes.rows
      .map((row) => {
        const r = row as { barcode: string; cnt: number; product_ids: number[] };
        return `${r.barcode} (${r.cnt} products: ${r.product_ids.join(", ")})`;
      })
      .join("; ");
    throw new Error(
      `Cannot add unique barcode index: duplicate barcodes exist. Resolve manually before restart: ${summary}`,
    );
  }
  await runSchemaStep("step_104", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS products_barcode_unique
    ON products (barcode) WHERE barcode IS NOT NULL AND TRIM(barcode) <> ''
  `);

  await runSchemaStep("step_105", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS display_code TEXT`);
  await runSchemaStep("step_106", sql`ALTER TABLE purchases ADD COLUMN IF NOT EXISTS purchase_number TEXT`);
  await runSchemaStep("step_107", sql`ALTER TABLE material_stock_lots ADD COLUMN IF NOT EXISTS lot_code TEXT`);
  await runSchemaStep("step_108", sql`
    CREATE TABLE IF NOT EXISTS business_ref_counters (
      namespace TEXT PRIMARY KEY,
      last_value INTEGER NOT NULL DEFAULT 0,
      CONSTRAINT business_ref_counters_last_value_non_negative CHECK (last_value >= 0)
    )
  `);
  await runSchemaStep("step_109", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS products_display_code_unique
    ON products (display_code)
    WHERE display_code IS NOT NULL AND TRIM(display_code) <> ''
  `);
  // Global purchase_number unique superseded by composite (book + number) in step_167/168.
  await runSchemaStep("step_110", sql`SELECT 1`);
  await runSchemaStep("step_111", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS material_stock_lots_lot_code_unique
    ON material_stock_lots (lot_code)
    WHERE lot_code IS NOT NULL AND TRIM(lot_code) <> ''
  `);

  await runSchemaStep("step_112", sql`
    CREATE TABLE IF NOT EXISTS custom_orders (
      id serial PRIMARY KEY,
      customer_id integer NOT NULL REFERENCES customers(id),
      sale_id integer REFERENCES sales(id),
      product_id integer REFERENCES products(id),
      description text NOT NULL,
      category text,
      metal_type text DEFAULT 'gold',
      purity text,
      gross_weight text,
      net_weight text,
      making_charge_type text DEFAULT 'fixed',
      making_charge_value text,
      agreed_price numeric(12,2),
      status text NOT NULL DEFAULT 'requested',
      notes text,
      requested_date date,
      fulfilled_date date,
      created_by integer,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await runSchemaStep("step_113", sql`
    CREATE INDEX IF NOT EXISTS custom_orders_customer_id_idx ON custom_orders (customer_id)
  `);
  await runSchemaStep("step_114", sql`
    CREATE INDEX IF NOT EXISTS custom_orders_status_idx ON custom_orders (status)
  `);
  await runSchemaStep("step_115", sql`
    ALTER TABLE custom_orders ADD COLUMN IF NOT EXISTS replacement_sale_id integer REFERENCES sales(id)
  `);
  await runSchemaStep("step_116", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS custom_orders_sale_id_unique
    ON custom_orders (sale_id)
    WHERE sale_id IS NOT NULL
  `);
  await runSchemaStep("step_117", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS custom_orders_replacement_sale_id_unique
    ON custom_orders (replacement_sale_id)
    WHERE replacement_sale_id IS NOT NULL
  `);
  await runSchemaStep("step_118", sql`
    ALTER TABLE products ADD COLUMN IF NOT EXISTS huid TEXT
  `);
  await runSchemaStep("step_119", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS huid TEXT
  `);
  await runSchemaStep("step_120", sql`
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS gstin TEXT
  `);
  await runSchemaStep("step_121", sql`
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_gstin TEXT
  `);
  await runSchemaStep("step_122", sql`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ
  `);
  await runSchemaStep("step_123", sql`
    ALTER TABLE attendance ADD COLUMN IF NOT EXISTS mark_status TEXT
  `);
  await runSchemaStep("step_124", sql`
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_name_snapshot TEXT
  `);
  await runSchemaStep("step_125", sql`
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_mobile_snapshot TEXT
  `);
  await runSchemaStep("step_126", sql`
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_city_snapshot TEXT
  `);
  await runSchemaStep("step_127", sql`
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_address_snapshot TEXT
  `);
  await runSchemaStep("step_128", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS hsn_code TEXT
  `);
  await runSchemaStep("step_129", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS gst_rate TEXT
  `);
  await runSchemaStep("step_130", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS barcode TEXT
  `);
  await runSchemaStep("step_131", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS display_code TEXT
  `);
  await runSchemaStep("step_132", sql`
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_method TEXT
  `);
  await runSchemaStep("step_133", sql`
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS recorded_by INTEGER
  `);

  await runSchemaStep("step_134", sql`
    ALTER TABLE historical_bills ADD COLUMN IF NOT EXISTS scan_file_name TEXT
  `);
  await runSchemaStep("step_135", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS tracking_mode TEXT DEFAULT 'labeled'`);
  await runSchemaStep("step_136", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS parent_product_id INTEGER`);
  await runSchemaStep("step_137", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS variant_color TEXT`);
  await runSchemaStep("step_138", sql`
    CREATE INDEX IF NOT EXISTS idx_products_parent_product_id ON products (parent_product_id)
  `);
  await runSchemaStep("step_139", sql`ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS variant_color TEXT`);
  await runSchemaStep("step_140", sql`UPDATE products SET tracking_mode = 'labeled' WHERE tracking_mode IS NULL`);
  await runSchemaStep("step_141", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ`);
  await runSchemaStep("step_142", sql`ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS product_label TEXT`);
  await runSchemaStep("step_143", sql`ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS variant_color TEXT`);
  await runSchemaStep("step_144", sql.raw(`
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'lucky') THEN
      ALTER TYPE product_category ADD VALUE 'lucky';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'bracelet') THEN
      ALTER TYPE product_category ADD VALUE 'bracelet';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'mala') THEN
      ALTER TYPE product_category ADD VALUE 'mala';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'tops') THEN
      ALTER TYPE product_category ADD VALUE 'tops';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'mangalsutra') THEN
      ALTER TYPE product_category ADD VALUE 'mangalsutra';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'bali') THEN
      ALTER TYPE product_category ADD VALUE 'bali';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'jhumka') THEN
      ALTER TYPE product_category ADD VALUE 'jhumka';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'kada') THEN
      ALTER TYPE product_category ADD VALUE 'kada';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'payal') THEN
      ALTER TYPE product_category ADD VALUE 'payal';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'toe_ring') THEN
      ALTER TYPE product_category ADD VALUE 'toe_ring';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'rudraksha') THEN
      ALTER TYPE product_category ADD VALUE 'rudraksha';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'anklet') THEN
      ALTER TYPE product_category ADD VALUE 'anklet';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'brooch') THEN
      ALTER TYPE product_category ADD VALUE 'brooch';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'product_category' AND e.enumlabel = 'other_jewellery') THEN
      ALTER TYPE product_category ADD VALUE 'other_jewellery';
    END IF;
  END $$;
`));
  await runSchemaStep("step_145", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS pricing_mode TEXT DEFAULT 'metal_plus_making'`);
  await runSchemaStep("step_146", sql`UPDATE products SET pricing_mode = 'metal_plus_making' WHERE pricing_mode IS NULL`);
  await runSchemaStep("step_147", sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS design_price TEXT`);
  await runSchemaStep("step_148", sql`ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS pricing_mode TEXT`);
  await runSchemaStep("step_149", sql`ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS design_price TEXT`);
  await runSchemaStep("step_150", sql`ALTER TABLE exchange_replacement_items ADD COLUMN IF NOT EXISTS pricing_mode TEXT`);
  await runSchemaStep("step_151", sql`ALTER TABLE exchange_replacement_items ADD COLUMN IF NOT EXISTS design_price TEXT`);
  await runSchemaStep("step_152", sql`ALTER TABLE product_images ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0`);
  await runSchemaStep("step_153", sql`ALTER TABLE custom_orders ADD COLUMN IF NOT EXISTS handover_image_url TEXT`);
  await runSchemaStep("step_154", sql`ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS metal_rate TEXT`);
  await runSchemaStep("step_155", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS invoice_number TEXT`);
  // Global invoice_number unique superseded by composite (book + number) in step_165/166.
  await runSchemaStep("step_156", sql`SELECT 1`);
  await runSchemaStep("step_157", sql`
    ALTER TABLE products ADD COLUMN IF NOT EXISTS original_stocked_quantity INTEGER NOT NULL DEFAULT 0
  `);
  // step_158/159: do NOT auto-UPDATE original_stocked_quantity from current quantity.
  // Inferring "original" from remaining qty understates partially sold lots and becomes sticky
  // (WHERE original = 0 only runs once). New creates/restocks already set/bump the column.
  // One-time controlled backfill (if needed) must be reviewed separately — not on every startup.
  await runSchemaStep("step_158", sql`SELECT 1`);
  await runSchemaStep("step_159", sql`SELECT 1`);
  // step_160/161: shared MLJ/PUR counters superseded by per-book namespaces (steps 167–170).
  // Neutral no-ops — historical remapping remains a separate supervised workflow.
  await runSchemaStep("step_160", sql`SELECT 1`);
  await runSchemaStep("step_161", sql`SELECT 1`);

  // Supplier bill number is optional; internal purchase_number remains the sequential PUR-### ref.
  await runSchemaStep(
    "step_162",
    sql`ALTER TABLE purchases ALTER COLUMN bill_number DROP NOT NULL`,
  );

  // Phase 1: Gold/Silver invoice books (nullable for legacy rows — no auto remapping).
  await runSchemaStep("step_163", sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS invoice_book TEXT`);
  await runSchemaStep("step_164", sql`ALTER TABLE purchases ADD COLUMN IF NOT EXISTS purchase_book TEXT`);

  // Replace global number uniqueness with composite (book + number).
  // Partial indexes ignore NULL book/number so legacy unnumbered rows never block startup.
  await runSchemaStep("step_165", sql`DROP INDEX IF EXISTS sales_invoice_number_unique`);
  await runSchemaStep("step_166", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS sales_invoice_book_number_unique
    ON sales (invoice_book, invoice_number)
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) <> ''
      AND invoice_book IS NOT NULL AND TRIM(invoice_book) <> ''
  `);
  await runSchemaStep("step_167", sql`DROP INDEX IF EXISTS purchases_purchase_number_unique`);
  await runSchemaStep("step_168", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS purchases_purchase_book_number_unique
    ON purchases (purchase_book, purchase_number)
    WHERE purchase_number IS NOT NULL AND TRIM(purchase_number) <> ''
      AND purchase_book IS NOT NULL AND TRIM(purchase_book) <> ''
  `);
  await runSchemaStep("step_169", sql`
    CREATE INDEX IF NOT EXISTS sales_invoice_number_lookup
    ON sales (invoice_number)
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) <> ''
  `);
  await runSchemaStep("step_170", sql`
    CREATE INDEX IF NOT EXISTS purchases_purchase_number_lookup
    ON purchases (purchase_number)
    WHERE purchase_number IS NOT NULL AND TRIM(purchase_number) <> ''
  `);

  // Legacy NULL-book uniqueness: numbered rows without a book cannot duplicate each other.
  // Does not remumber; does not block cross-book shared display strings (Gold vs Silver).
  await runSchemaStep("step_171", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS sales_invoice_number_legacy_null_book_unique
    ON sales (invoice_number)
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) <> ''
      AND (invoice_book IS NULL OR TRIM(invoice_book) = '')
  `);
  await runSchemaStep("step_172", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS purchases_purchase_number_legacy_null_book_unique
    ON purchases (purchase_number)
    WHERE purchase_number IS NOT NULL AND TRIM(purchase_number) <> ''
      AND (purchase_book IS NULL OR TRIM(purchase_book) = '')
  `);

  // Allow NULL (legacy) or gold/silver only — never rewrite historical rows.
  await runSchemaStep("step_173", sql`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'sales_invoice_book_check'
      ) THEN
        ALTER TABLE sales ADD CONSTRAINT sales_invoice_book_check
          CHECK (invoice_book IS NULL OR invoice_book IN ('gold', 'silver'));
      END IF;
    END $$
  `);
  await runSchemaStep("step_174", sql`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'purchases_purchase_book_check'
      ) THEN
        ALTER TABLE purchases ADD CONSTRAINT purchases_purchase_book_check
          CHECK (purchase_book IS NULL OR purchase_book IN ('gold', 'silver'));
      END IF;
    END $$
  `);

  // Per-book counter seeds — never decrease. Raise to max(book rows, legacy NULL-book rows).
  // Floors (owner-authoritative): Gold sales 30→031, Silver 9→010, Gold PUR 43→044, Silver PUR 1→002.
  await runSchemaStep("step_175", sql`
    INSERT INTO business_ref_counters (namespace, last_value)
    SELECT 'MLJ:GOLD', GREATEST(
      30,
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5) AS INTEGER))
        FROM sales
        WHERE invoice_book = 'gold'
          AND invoice_number ~ '^MLJ-[0-9]+$'
      ), 0),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5) AS INTEGER))
        FROM sales
        WHERE (invoice_book IS NULL OR TRIM(invoice_book) = '')
          AND invoice_number ~ '^MLJ-[0-9]+$'
      ), 0)
    )
    ON CONFLICT (namespace) DO UPDATE
      SET last_value = GREATEST(
        business_ref_counters.last_value,
        EXCLUDED.last_value
      )
  `);
  await runSchemaStep("step_176", sql`
    INSERT INTO business_ref_counters (namespace, last_value)
    SELECT 'MLJ:SILVER', GREATEST(
      9,
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5) AS INTEGER))
        FROM sales
        WHERE invoice_book = 'silver'
          AND invoice_number ~ '^MLJ-[0-9]+$'
      ), 0),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(invoice_number FROM 5) AS INTEGER))
        FROM sales
        WHERE (invoice_book IS NULL OR TRIM(invoice_book) = '')
          AND invoice_number ~ '^MLJ-[0-9]+$'
      ), 0)
    )
    ON CONFLICT (namespace) DO UPDATE
      SET last_value = GREATEST(
        business_ref_counters.last_value,
        EXCLUDED.last_value
      )
  `);
  await runSchemaStep("step_177", sql`
    INSERT INTO business_ref_counters (namespace, last_value)
    SELECT 'PUR:GOLD', GREATEST(
      43,
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(purchase_number FROM 5) AS INTEGER))
        FROM purchases
        WHERE purchase_book = 'gold'
          AND purchase_number ~ '^PUR-[0-9]+$'
      ), 0),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(purchase_number FROM 5) AS INTEGER))
        FROM purchases
        WHERE (purchase_book IS NULL OR TRIM(purchase_book) = '')
          AND purchase_number ~ '^PUR-[0-9]+$'
      ), 0)
    )
    ON CONFLICT (namespace) DO UPDATE
      SET last_value = GREATEST(
        business_ref_counters.last_value,
        EXCLUDED.last_value
      )
  `);
  await runSchemaStep("step_178", sql`
    INSERT INTO business_ref_counters (namespace, last_value)
    SELECT 'PUR:SILVER', GREATEST(
      1,
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(purchase_number FROM 5) AS INTEGER))
        FROM purchases
        WHERE purchase_book = 'silver'
          AND purchase_number ~ '^PUR-[0-9]+$'
      ), 0),
      COALESCE((
        SELECT MAX(CAST(SUBSTRING(purchase_number FROM 5) AS INTEGER))
        FROM purchases
        WHERE (purchase_book IS NULL OR TRIM(purchase_book) = '')
          AND purchase_number ~ '^PUR-[0-9]+$'
      ), 0)
    )
    ON CONFLICT (namespace) DO UPDATE
      SET last_value = GREATEST(
        business_ref_counters.last_value,
        EXCLUDED.last_value
      )
  `);

  // One in-stock catalogue piece per HUID (voided/sold rows may retain historical huid text).
  // Preflight only — never auto-clears, merges, or rewrites product/sale HUID rows.
  const duplicateActiveHuids = await db.execute(sql`
    SELECT upper(btrim(huid)) AS huid_key,
           COUNT(*)::int AS cnt,
           array_agg(id ORDER BY id) AS product_ids,
           array_agg(quantity ORDER BY id) AS quantities,
           array_agg(COALESCE(status, '') ORDER BY id) AS statuses
    FROM products
    WHERE huid IS NOT NULL
      AND btrim(huid) <> ''
      AND quantity > 0
      AND COALESCE(status, '') <> 'sold'
      AND deactivated_at IS NULL
    GROUP BY upper(btrim(huid))
    HAVING COUNT(*) > 1
  `);
  if (duplicateActiveHuids.rows.length > 0) {
    const summary = duplicateActiveHuids.rows
      .map((row) => {
        const r = row as {
          huid_key: string;
          cnt: number;
          product_ids: number[];
          quantities: number[];
          statuses: string[];
        };
        const ids = Array.isArray(r.product_ids) ? r.product_ids.join(", ") : String(r.product_ids);
        const qtys = Array.isArray(r.quantities) ? r.quantities.join(", ") : String(r.quantities);
        const statuses = Array.isArray(r.statuses) ? r.statuses.join(", ") : String(r.statuses);
        return `${r.huid_key} (${r.cnt} products id=[${ids}] qty=[${qtys}] status=[${statuses}])`;
      })
      .join("; ");
    throw new Error(
      `Cannot add products_active_huid_unique: duplicate active in-stock HUIDs exist. `
      + `Resolve manually before restart (no automatic cleanup): ${summary}`,
    );
  }
  await runSchemaStep("step_179", sql`
    CREATE UNIQUE INDEX IF NOT EXISTS products_active_huid_unique
    ON products ((upper(btrim(huid))))
    WHERE huid IS NOT NULL
      AND btrim(huid) <> ''
      AND quantity > 0
      AND COALESCE(status, '') <> 'sold'
      AND deactivated_at IS NULL
  `);

  // Multi-customised billing: one sale may fulfil several custom orders (one per line).
  await runSchemaStep("step_180", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS custom_order_id integer
  `);
  await runSchemaStep("step_181", sql`
    DROP INDEX IF EXISTS custom_orders_sale_id_unique
  `);
  await runSchemaStep("step_182", sql`
    DROP INDEX IF EXISTS custom_orders_replacement_sale_id_unique
  `);
  await runSchemaStep("step_183", sql`
    CREATE INDEX IF NOT EXISTS custom_orders_sale_id_idx
    ON custom_orders (sale_id)
    WHERE sale_id IS NOT NULL
  `);
  await runSchemaStep("step_184", sql`
    CREATE INDEX IF NOT EXISTS custom_orders_replacement_sale_id_idx
    ON custom_orders (replacement_sale_id)
    WHERE replacement_sale_id IS NOT NULL
  `);
  await runSchemaStep("step_185", sql`
    CREATE INDEX IF NOT EXISTS sale_items_custom_order_id_idx
    ON sale_items (custom_order_id)
    WHERE custom_order_id IS NOT NULL
  `);

  // Soft-delete voided sales (owner). Keeps invoice_number rows so sequences never reuse numbers.
  await runSchemaStep("step_186", sql`
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ
  `);
  await runSchemaStep("step_187", sql`
    ALTER TABLE sales ADD COLUMN IF NOT EXISTS deleted_by INTEGER
  `);
  await runSchemaStep("step_188", sql`
    CREATE INDEX IF NOT EXISTS sales_deleted_at_idx
    ON sales (deleted_at)
    WHERE deleted_at IS NOT NULL
  `);

  // Immutable sold-product catalogue fields on sale_items (bill-time snapshot).
  await runSchemaStep("step_189", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS product_name TEXT
  `);
  await runSchemaStep("step_190", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS category TEXT
  `);
  await runSchemaStep("step_191", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS item_type_key TEXT
  `);
  await runSchemaStep("step_192", sql`
    ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS origin_type TEXT
  `);

  logger.info({ steps: 192 }, "Schema initialization complete");
}
