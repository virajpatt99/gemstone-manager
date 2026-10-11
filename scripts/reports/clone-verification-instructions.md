# Clone-based business reference dry-run

**Read-only.** No automatic copy of production data from this repo.

## Prerequisites

1. An **isolated PostgreSQL database** containing a snapshot of the data you intend to migrate (restore from backup, Supabase branch, staging mirror, etc.).
2. A connection URL for that instance only.

### This repo (Supabase)

Local `.env` typically has `DATABASE_URL` (pooler) and `SUPABASE_URL` — treat **`DATABASE_URL` as primary, not an isolated clone**.

**Automated branch listing/creation** needs **`SUPABASE_ACCESS_TOKEN`** (Personal Access Token from Supabase dashboard → Account → Access Tokens) or an interactive `npx supabase login`. The service role key is **not** a substitute for branch management.

**Manual clone (no CLI):** Supabase dashboard → **Branches** (requires eligible plan) → create branch → copy **branch** connection string (session pooler URI) into `BUSINESS_REF_DRY_RUN_DATABASE_URL` for the dry-run shell only.

**Capability probe (no secrets):** `node scripts/probe-clone-capability.mjs`

**One-shot verify (after clone URL is set):** `node scripts/run-isolated-clone-verification.mjs`

### Local PostgreSQL (when Supabase has no branch/backup)

Use a **throwaway local database** restored from an **approved** one-time dump of primary data. The dry-run scripts only need `SELECT` on `products`, `purchases`, `material_stock_lots`, and `stock_movements` (standard public schema).

1. Install **PostgreSQL client tools** (`pg_dump`, `pg_restore`, `psql`) and a local server (native install or Docker), **only if you authorize installation**.
2. **You explicitly approve** a single read-only export (`pg_dump -Fc` or dashboard export if available).
3. Restore into local Postgres (new empty database; do not overwrite production).
4. Set `BUSINESS_REF_DRY_RUN_DATABASE_URL` to the **local** URI (session only; e.g. host `localhost`).
5. Run with `--require-isolated-clone` — never point this at primary `DATABASE_URL` for sign-off.

Prefer PostgreSQL **16 or 17** to match Supabase (repo schema dump references 16.x; live project may be newer).

## Configure (do not commit secrets)

Set **one** of these in the environment or a local `.env` used only for dry-run sessions:

| Variable | Purpose |
|----------|---------|
| `BUSINESS_REF_DRY_RUN_DATABASE_URL` | **Preferred** — explicit target for numbering dry-run |
| `DATABASE_CLONE_URL` | Alternate name for the same intent |

**URL priority (when connected):** `BUSINESS_REF_DRY_RUN_DATABASE_URL` → `DATABASE_CLONE_URL` → `DATABASE_URL` (dev fallback only).

### Production / sign-off runs (mandatory)

Set **`BUSINESS_REF_REQUIRE_ISOLATED_CLONE=1`** in the shell **or** pass **`--require-isolated-clone`** on both scripts.

With that flag:

- Scripts **only** connect when a clone URL variable is set.
- **`DATABASE_URL` is not used** — no silent fallback to primary.
- Exit code **2** if clone vars are missing.

## Run

```text
npm exec --prefix scripts tsx -- scripts/business-reference-migration-dry-run.mjs --require-isolated-clone
npm exec --prefix scripts tsx -- scripts/validate-business-ref-dry-run.mjs --require-isolated-clone
```

Outputs:

- `scripts/output/business-reference-migration-dry-run.json` includes `connectionSource`, `cloneUsed`, `databaseTargetSummary` (host/database only — no credentials).
- Validation JSON on stdout (`ok: true` when artifact matches live recompute on the **same** target).

## Sign-off gate

Clone verification is **pending** until:

1. A clone URL is configured as above.
2. Both scripts succeed with `--require-isolated-clone`.
3. Stakeholders compare `proposedMappings` and `productsSkippedDisplayCodeBackfill` to expectations.

## Backup before any future migration

1. `pg_dump -Fc` (or provider backup) immediately before DDL.
2. Restore to a throwaway instance and smoke-test MLJ scan, `PUR-87282006` purchase search, reports, WePrint CSV sample.
3. Run this dry-run pair on the restore clone with `--require-isolated-clone`.
