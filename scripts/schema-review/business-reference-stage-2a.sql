-- Business reference schema — Stage 2A (canonical DDL)
-- Kept in sync with artifacts/api-server/src/lib/startupSchema.ts steps 105–111.
-- Idempotent: safe to re-run on empty or partially migrated databases.
-- Production: run only after stakeholder approval (see scripts/reports/business-reference-stage-2a-runbook.md).

-- ---------------------------------------------------------------------------
-- 1. Nullable business reference columns (no PK/FK/barcode/bill_number changes)
-- ---------------------------------------------------------------------------

ALTER TABLE products ADD COLUMN IF NOT EXISTS display_code TEXT;

ALTER TABLE purchases ADD COLUMN IF NOT EXISTS purchase_number TEXT;

ALTER TABLE material_stock_lots ADD COLUMN IF NOT EXISTS lot_code TEXT;

-- ---------------------------------------------------------------------------
-- 2. Counter table (namespace-scoped sequences for runtime allocation)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS business_ref_counters (
  namespace TEXT PRIMARY KEY,
  last_value INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT business_ref_counters_last_value_non_negative CHECK (last_value >= 0)
);

-- ---------------------------------------------------------------------------
-- 3. Partial unique indexes (multiple NULL / empty; unique non-empty values)
--    Pattern matches products_barcode_unique in startupSchema step_104.
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS products_display_code_unique
  ON products (display_code)
  WHERE display_code IS NOT NULL AND TRIM(display_code) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS purchases_purchase_number_unique
  ON purchases (purchase_number)
  WHERE purchase_number IS NOT NULL AND TRIM(purchase_number) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS material_stock_lots_lot_code_unique
  ON material_stock_lots (lot_code)
  WHERE lot_code IS NOT NULL AND TRIM(lot_code) <> '';

-- Optional non-unique lookup indexes (add only if explain plans show need):
-- CREATE INDEX IF NOT EXISTS purchases_purchase_number_lookup ON purchases (purchase_number)
--   WHERE purchase_number IS NOT NULL;
