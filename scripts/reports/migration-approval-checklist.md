# Business reference migration — approval checklist

**Status: proposal only.** No DDL/DML from this document.

## Pre-migration

- [ ] Isolated clone dry-run + validate with `--require-isolated-clone` archived (`business-reference-migration-dry-run.json`, validation `ok: true`).
- [ ] Stakeholder sign-off on prefix policy (GR/GC/GP/GT/GM/SP) and live `proposedMappings`.
- [ ] `pg_dump -Fc` (or provider backup) taken immediately before maintenance window.
- [ ] Restore drill on throwaway instance (login, MLJ scan, purchase search `PUR-87282006`, material lot 421, one report export, one WePrint CSV row).

## DDL (nullable columns + indexes)

- [ ] `products.display_code` — `text NULL`, **UNIQUE** where not null.
- [ ] `purchases.purchase_number` — `text NULL`, **UNIQUE** where not null.
- [ ] `material_stock_lots.lot_code` — `text NULL`, **UNIQUE** where not null.
- [ ] `business_ref_counters` — `namespace text PRIMARY KEY`, `last_value integer NOT NULL DEFAULT 0`.
- [ ] No changes to PKs/FKs, `products.barcode`, or movement `reference` columns.

## Counter allocation (concurrency)

- [ ] Per-namespace `UPDATE business_ref_counters SET last_value = last_value + 1 WHERE namespace = $1 RETURNING last_value` in same transaction as row insert.
- [ ] Row-level lock / `FOR UPDATE` on counter row; insert namespace on first use.
- [ ] Post-deploy stress test: two concurrent product creates in same prefix → distinct codes.

## Backfill (batch, deterministic)

- [ ] **Eligibility:** non-empty `barcode`, empty `display_code` (`partitionProductsForDisplayCodeBackfill`).
- [ ] **Purchases:** `ORDER BY id` → `PUR-0001…`; **never** overwrite `bill_number`.
- [ ] **Products:** group by resolved prefix; `ORDER BY id` within prefix → `GR0001`, `GP0001`, `GT0001`, etc.
- [ ] **Material lots:** per purchase, `ORDER BY id` → `LOT-{purchase_number}-{seq}`.
- [ ] **Stock / material movements:** no backfill of `reference` (e.g. keep `PUR-87282006` on `material_lot_movements`).
- [ ] Seed `business_ref_counters` to max sequence per namespace after backfill.

## Application behavior

- [ ] Purchase create: allocate `purchase_number`; keep supplier/`autoBill` in `bill_number`.
- [ ] Product create: allocate `display_code` when barcode assigned; never replace MLJ barcode/QR.
- [ ] UI: show business refs + legacy bill / barcode footnotes.
- [ ] Search: `ilike` on `bill_number` still finds timestamp bills.

## Historical import

- [ ] Imported barcodes preserved; next sequence in prefix for new `display_code`.
- [ ] Imported supplier bill numbers in `bill_number`; new `purchase_number` from counter.
- [ ] UNIQUE constraints surface duplicates before commit.

## Rollback

- [ ] Deploy previous app release (ignores new columns).
- [ ] Nullable columns — no FK breakage.
- [ ] Optional column drop only after backup; never revert barcodes or PKs.

## Post-migration reconciliation

- [ ] Row counts: products with barcode vs rows with `display_code`.
- [ ] No duplicate `display_code` / `purchase_number` / `lot_code`.
- [ ] Counter finals match max assigned sequences.
- [ ] Sample: MLJ scan, WePrint 7-column CSV, BLE/dtpweb/A4 label, GST invoice id pattern unchanged.
