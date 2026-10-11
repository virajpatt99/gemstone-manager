# Business reference schema — Stage 2A review pack

**Status: REVIEW ONLY — DDL not wired into `startupSchema.ts` and not executed.**

## Files in this pack

| Path | Role |
|------|------|
| `scripts/schema-review/business-reference-stage-2a.sql` | Idempotent DDL for DBA / clone verification |
| `scripts/schema-review/startupSchema-step-105-proposed.ts.fragment` | Copy into `startupSchema.ts` after approval |
| `lib/db/src/schema/products.ts` | `displayCode` column (Drizzle) |
| `lib/db/src/schema/purchases.ts` | `purchaseNumber` column (Drizzle) |
| `lib/db/src/schema/material-stock.ts` | `lotCode` column (Drizzle) |
| `lib/db/src/schema/business-ref-counters.ts` | Counter table (Drizzle) |
| `scripts/test-business-reference-schema-review.mjs` | Static review tests (no DB) |

## Design summary

| Object | Type | Uniqueness |
|--------|------|------------|
| `products.display_code` | `TEXT NULL` | Partial unique index on non-empty trim |
| `purchases.purchase_number` | `TEXT NULL` | Partial unique index on non-empty trim |
| `material_stock_lots.lot_code` | `TEXT NULL` | Partial unique index on non-empty trim |
| `business_ref_counters` | `namespace TEXT PK`, `last_value INT NOT NULL DEFAULT 0`, `CHECK (last_value >= 0)` | PK on namespace |

**Unchanged:** PKs/FKs, `products.barcode`, `purchases.bill_number`, `stock_movements.reference`, `material_lot_movements.reference`, WePrint/QR/scan paths.

## Existing rows before backfill

- All new columns default to **NULL** for every existing row.
- Current API and UI do not read or write these columns (Stage 2B+).
- Display helpers (`formatProductBusinessRef`, etc.) keep today’s fallbacks when stored refs are absent.
- Legacy purchase bills (e.g. `PUR-87282006`) remain in `bill_number`; movements that reference them are untouched.
- Partial unique indexes allow **unlimited** rows with `NULL` or whitespace-only values; only non-empty assigned codes must be unique.

## Uniqueness enforcement

PostgreSQL partial unique indexes (same pattern as `products_barcode_unique`, step_104):

```sql
WHERE display_code IS NOT NULL AND TRIM(display_code) <> ''
```

Duplicate non-null codes fail on `INSERT`/`UPDATE`. Empty string should be normalized to `NULL` in application code before persist.

**Optional pre-index guard (recommended before first production backfill):** run dry-run JSON + `validate-business-ref-dry-run.mjs`; on clone, query for duplicate proposed codes before writing. No automatic duplicate scan is added in Stage 2A startup steps (unlike barcode step_104 preflight) because columns start empty.

## PostgreSQL counter adapter (Stage 2B — same transaction as insert)

Implement `BusinessRefCounterAdapter` from `lib/jewellery-items/src/businessReferenceAllocator.ts` using the caller’s Drizzle/sql transaction handle:

```sql
-- Single round-trip; row lock via UPDATE; first use inserts via upsert alternative below.
INSERT INTO business_ref_counters (namespace, last_value)
VALUES ($1, 1)
ON CONFLICT (namespace) DO UPDATE
  SET last_value = business_ref_counters.last_value + 1
RETURNING last_value;
```

Alternative (two statements, still one transaction):

```sql
INSERT INTO business_ref_counters (namespace, last_value)
VALUES ($1, 0)
ON CONFLICT (namespace) DO NOTHING;

UPDATE business_ref_counters
SET last_value = last_value + 1
WHERE namespace = $1
RETURNING last_value;
```

**Usage contract:**

1. Open existing route transaction (e.g. purchase create in `purchases.ts`).
2. `reserveNext('PUR')` → format `purchase_number` → `INSERT INTO purchases (…, purchase_number, bill_number)`.
3. For each material lot: `reserveNext('LOT:' || purchase_number)` → `lot_code` → lot insert.
4. For product: `reserveNext(prefix)` → `display_code` → product update after barcode assign.
5. Commit or rollback together; counter bump rolls back with failed insert.

Namespaces match Stage 1: `PUR`, product prefix (`GR`, …), `LOT:PUR-0001`, `LOT:ORPHAN`.

After **approved backfill**, seed counters to `MAX(sequence)` per namespace from `analyzeBackfillDryRun().counterNamespaces` in a separate approved DML step.

## Proposed `startupSchema` integration

After approval, append fragment `startupSchema-step-105-proposed.ts.fragment` before the barcode duplicate check **or** after step_104 (indexes independent of barcode). Update final log `{ steps: N }`.

**Do not merge until:** isolated clone dry-run sign-off + maintenance window approval.

## Compatibility and deployment risks

| Risk | Mitigation |
|------|------------|
| **Startup DDL on deploy** | Merging fragment runs DDL on every api-server boot until reverted; keep fragment separate until go-live. |
| **Drizzle ahead of DB** | New Drizzle fields are optional; routes must not `SELECT`/insert columns until DDL applied (Stage 2B). |
| **Supabase / managed PG** | `ADD COLUMN IF NOT EXISTS` is supported; brief metadata locks on large tables possible. |
| **Rollback** | Drop indexes + columns + counter table only if no production data in new columns; safer rollback = leave columns NULL and revert app. |
| **Lock contention** | Hot namespace (e.g. `GR`) serializes on one counter row; acceptable for shop volume; monitor if needed. |
| **Empty string vs NULL** | App must trim and store NULL, not `''`, to avoid bypassing uniqueness intent. |
| **Backfill vs runtime** | Run backfill before enabling allocators, or seed counters above backfill max to avoid duplicate codes. |

## Next approval required

1. **Schema DDL approval** — merge startup fragment or run review SQL on clone.
2. **Backfill approval** — separate DML checklist (`migration-approval-checklist.md`).
3. **Stage 2B** — Postgres adapter + API wiring (out of scope for 2A).
