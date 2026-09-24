-- Operational purchase management tables (separate from sales and historical_bills archive).
-- Canonical copy: keep synchronized with supabase-schema.sql appendix and app.ts DDL.
-- Applied automatically on API startup via app.ts CREATE TABLE IF NOT EXISTS + ALTER migrations.
-- Safe to run manually on existing databases.

CREATE TABLE IF NOT EXISTS purchases (
  id serial PRIMARY KEY,
  bill_number text NOT NULL,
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
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id serial PRIMARY KEY,
  purchase_id integer NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  product_id integer REFERENCES products(id),
  intake_type text NOT NULL DEFAULT 'material',
  item_type_key text,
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
);

-- Legacy backfill (run once on existing DBs):
-- UPDATE purchase_items SET intake_type = 'finished' WHERE intake_type IS NULL AND product_id IS NOT NULL;
-- UPDATE purchase_items SET intake_type = 'material' WHERE intake_type IS NULL;

CREATE TABLE IF NOT EXISTS purchase_payments (
  id serial PRIMARY KEY,
  purchase_id integer NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL,
  payment_date date NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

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
);

CREATE INDEX IF NOT EXISTS idx_material_stock_lots_metal ON material_stock_lots(metal_type);
CREATE INDEX IF NOT EXISTS idx_material_stock_lots_status ON material_stock_lots(status);
CREATE INDEX IF NOT EXISTS idx_material_stock_lots_purchase ON material_stock_lots(purchase_id);
