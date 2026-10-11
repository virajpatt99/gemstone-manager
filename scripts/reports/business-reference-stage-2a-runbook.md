# Business reference Stage 2A — migration runbook

**Status:** DDL prepared in repo (`startupSchema` steps 105–111 + canonical SQL). **Do not run on production until stakeholder sign-off.**

This runbook covers **DDL only** (nullable columns, counter table, partial unique indexes). **Backfill and counter seeding** are separate approved DML steps.

---

## What Stage 2A changes

| Object | Change |
|--------|--------|
| `products.display_code` | `TEXT NULL` + partial unique index |
| `purchases.purchase_number` | `TEXT NULL` + partial unique index |
| `material_stock_lots.lot_code` | `TEXT NULL` + partial unique index |
| `business_ref_counters` | New table (`namespace` PK, `last_value >= 0`) |

**Unchanged:** PKs/FKs, `products.barcode`, `purchases.bill_number`, `stock_movements.reference`, `material_lot_movements.reference`, WePrint 7-column CSV, QR/barcode payloads.

**Canonical DDL:** `scripts/schema-review/business-reference-stage-2a.sql`  
**Self-hosted boot:** `artifacts/api-server/src/lib/startupSchema.ts` steps **105–111** (runs on api-server start).

---

## Pre-migration (isolated clone validation)

1. Restore an **isolated** PostgreSQL clone (Supabase branch, staging mirror, or local restore from approved dump). **Do not** use primary `DATABASE_URL` for sign-off dry-runs.
2. Set `BUSINESS_REF_DRY_RUN_DATABASE_URL` to the clone only (see `scripts/reports/clone-verification-instructions.md`).
3. Run read-only planner:
   ```bash
   npm exec --prefix scripts tsx -- scripts/business-reference-migration-dry-run.mjs --require-isolated-clone
   ```
4. Validate output:
   ```bash
   node scripts/validate-business-ref-dry-run.mjs scripts/output/business-reference-migration-dry-run.json
   ```
   Archive JSON + validation result for approval.
5. Review `duplicateDisplayCodes`, `prefixAmbiguities`, and `purchaseBillDuplicates` in the dry-run; resolve or accept before backfill approval.
6. Take **`pg_dump -Fc`** (or provider backup) **immediately before** the production maintenance window.

**Local allocator verification (optional, already passed on verify DB):** `%TEMP%\gemstone-bizref-integration-result.txt` → `INTEGRATION_OK`. Re-run only if allocator, counter adapter, or Stage 2A schema changes.

---

## Deployment order

| Step | Action | Notes |
|------|--------|--------|
| 1 | **Backup** | Full DB backup; confirm restore drill on throwaway instance. |
| 2 | **Apply Stage 2A DDL** | **Before** or **with** current app that reads/writes new columns. |
| 3 | **Deploy api-server** | Restarts run steps 105–111 idempotently if self-hosted. |
| 4 | **Deploy jewelry-shop** | Already uses formatters + search; safe once API has columns. |
| 5 | **Smoke test** | Login, product list, purchase search by legacy bill (e.g. `PUR-87282006`), MLJ barcode scan, one inventory export, one WePrint CSV row. |
| 6 | **(Optional, separate approval)** | Historical backfill + counter seed (below). |

### Applying DDL

**Self-hosted (DATABASE_URL on api-server):** Deploy build with merged `startupSchema`; restart api-server once. Confirm logs: `Schema initialization complete` with `steps: 111`.

**Supabase / manual:** Run `scripts/schema-review/business-reference-stage-2a.sql` in an approved SQL migration or dashboard session (same statements as steps 105–111). Ensure `material_stock_lots` exists (created by earlier startup steps if not in `supabase-schema.sql` baseline).

**Fresh DB from `supabase-schema.sql`:** End-of-file Stage 2A block applies the same objects; run full init/`startupSchema` afterward for tables not in the dump.

---

## Rollback

### Application rollback (preferred)

Deploy the **previous app release** only if that release does **not** reference missing columns. **Current release requires Stage 2A columns** — rolling back app without DDL leaves the DB compatible (NULL columns), but rolling back app **before** DDL on a DB that never got Stage 2A will break.

**Safest:** Keep Stage 2A DDL in place; nullable columns with NULL values are harmless to older code that ignores them.

### DDL rollback (destructive — avoid if any codes assigned)

Only after backup and explicit approval:

```sql
DROP INDEX IF EXISTS material_stock_lots_lot_code_unique;
DROP INDEX IF EXISTS purchases_purchase_number_unique;
DROP INDEX IF EXISTS products_display_code_unique;
DROP TABLE IF EXISTS business_ref_counters;
ALTER TABLE material_stock_lots DROP COLUMN IF EXISTS lot_code;
ALTER TABLE purchases DROP COLUMN IF EXISTS purchase_number;
ALTER TABLE products DROP COLUMN IF EXISTS display_code;
```

Does **not** revert barcodes, bill numbers, or movement references.

---

## Backfill (separate DML approval — not Stage 2A)

Use `lib/jewellery-items/src/businessReferenceBackfill.ts` planner output from the dry-run JSON.

| Entity | Field | Rule |
|--------|-------|------|
| Purchases | `purchase_number` | `ORDER BY id` → `PUR-0001`, …; **never** update `bill_number` |
| Products | `display_code` | Eligible: non-empty `barcode`, empty `display_code`; prefix groups → `GR0001`, … |
| Material lots | `lot_code` | Per purchase, `ORDER BY id` → `LOT-{purchase_number}-{seq}`; orphans use orphan formatter |
| Movements | — | **No** update to `reference` columns |

Run in batches inside a maintenance window; verify uniqueness against partial indexes after each batch.

---

## Counter seeding (after backfill or before mixed live traffic)

Runtime allocation uses `business_ref_counters` (`artifacts/api-server/src/lib/businessRefCounter.ts`). **Seed so `last_value` ≥ max assigned sequence** per namespace, or the next create may collide.

### Namespaces

| Namespace | Source |
|-----------|--------|
| `PUR` | Max purchase sequence (`PUR-NNNN` → N) |
| Product prefixes (`GR`, `GC`, `GP`, `GT`, `GM`, `SP`, …) | Max sequence within prefix from backfill / existing `display_code` |
| `LOT:{purchase_number}` | One namespace **per purchase** with a `purchase_number` (e.g. `LOT:PUR-0001`) — max lot index on that purchase |
| `LOT:ORPHAN` | Max sequence among lots with `purchase_id IS NULL` (`MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE`) |

Dry-run JSON `counterNamespaces` includes **product prefixes + `PUR` only**. **You must also compute** `LOT:*` and `LOT:ORPHAN` from material lot mappings before enabling concurrent creates.

### Seed pattern (per namespace)

Idempotent upsert after backfill (run in approved transaction; adjust values from dry-run / SQL aggregates):

```sql
INSERT INTO business_ref_counters (namespace, last_value)
VALUES ('PUR', 42)
ON CONFLICT (namespace) DO UPDATE
  SET last_value = GREATEST(business_ref_counters.last_value, EXCLUDED.last_value);
```

Repeat for each product prefix (`GR`, `GC`, …) and each `LOT:PUR-0001` (etc.), and `LOT:ORPHAN`.

**Example — max lot index per purchase after backfill:**

```sql
SELECT p.purchase_number,
       COUNT(*)::int AS lot_count
FROM material_stock_lots msl
JOIN purchases p ON p.id = msl.purchase_id
WHERE p.purchase_number IS NOT NULL AND TRIM(p.purchase_number) <> ''
GROUP BY p.purchase_number;
```

For each row, seed namespace `'LOT:' || purchase_number` with `last_value = lot_count` (or max parsed suffix from `lot_code` if already assigned).

**Orphan lots:**

```sql
SELECT COUNT(*)::int FROM material_stock_lots WHERE purchase_id IS NULL;
```

Seed `LOT:ORPHAN` to that count (or max orphan sequence from proposed backfill).

### Order relative to backfill

- **Greenfield (no backfill):** DDL → deploy app → counters start at 1 on first create.
- **Existing data:** DDL → backfill → **seed all namespaces** → deploy app (or freeze creates during backfill+seed).

---

## Post-migration reconciliation

- [ ] Api-server log: `steps: 111`
- [ ] `\d products` / `\d purchases` / `\d material_stock_lots` show new columns
- [ ] `business_ref_counters` exists
- [ ] No duplicate non-null `display_code`, `purchase_number`, `lot_code`
- [ ] Sample legacy bill search still finds `bill_number`
- [ ] MLJ scan + WePrint row unchanged (barcode/QR columns)
- [ ] Counter finals ≥ max assigned codes per namespace

---

## Next approval required

1. **Production DDL execution** — stakeholder sign-off on this runbook + archived clone dry-run (`validation ok: true`).
2. **Maintenance window** — backup + DDL apply (Supabase SQL or api-server restart).
3. **Backfill + counter seed** — separate checklist (`scripts/reports/migration-approval-checklist.md`); includes full `LOT:*` / `LOT:ORPHAN` seed plan.

**Not in scope without new approval:** production DML, Supabase dashboard changes from this repo, commit/push/deploy (operator action).
