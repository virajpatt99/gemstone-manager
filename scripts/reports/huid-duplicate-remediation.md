# HUID step 179 — duplicate active HUID remediation (read-only procedure)

**Do not run against production from this document without an explicit owner decision and a verified backup.**

## What step 179 does

On API startup, before creating `products_active_huid_unique`:

1. Selects active in-stock products (`quantity > 0`, status not `sold`, not deactivated) that share the same normalized HUID (`upper(btrim(huid))`).
2. If any duplicate group exists, **throws** with product ids, quantities, and statuses.
3. Does **not** UPDATE, DELETE, merge, or clear HUID values automatically.

If the unique index already exists, PostgreSQL `CREATE UNIQUE INDEX IF NOT EXISTS` is a no-op and the preflight still runs first — duplicates will keep blocking restarts until resolved.

## Could production data block startup?

Yes, if two or more **active in-stock** product rows share the same non-empty HUID. Sold-out (`quantity = 0` / `sold`) and deactivated rows are excluded from the uniqueness predicate.

## Safe discovery (local verify clone only)

```bash
# Local isolated DB only — refuses remote hosts
node scripts/preflight-local-active-huid-duplicates.mjs
```

For a production **read-only** check, use the Supabase SQL editor (or a replica) with a SELECT matching the preflight query in `startupSchema.ts` (duplicateActiveHuids). Do not run UPDATE/DELETE from this guide until ownership confirms the correct surviving product.

## Remediation principles

1. Identify which product rows are true duplicates vs data-entry errors.
2. Prefer correcting the incorrect row’s `huid` (clear or assign a new unique hallmark) after stock verification.
3. Never delete historical sales lines; `sale_items.huid` is audit history.
4. After remediation, restart API and confirm `/api/healthz` is healthy.
5. Keep a written record of product ids changed.

## Explicit non-actions

- Do not drop `products_active_huid_unique`.
- Do not weaken the partial index predicate.
- Do not auto-clear HUIDs in startup code.
