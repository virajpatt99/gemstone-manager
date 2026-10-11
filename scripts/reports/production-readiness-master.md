# MLJ / Gemstone Manager — Production Readiness Master Report

Generated during a read-only / non-destructive pass. **No commit, push, deploy, or data deletion was performed.**

---

## Executive summary

| Workstream | Status | Notes |
|------------|--------|--------|
| 1 — Premium luxury UI | **In progress (foundation applied)** | Global champagne-gold theme, MLJ logo watermark, owner/manager gold “Create a Bill” CTA, shared `mlj-*` utilities. Full page-by-page polish remains incremental. |
| 2 — E2E testing & fixes | **Partially automated; live E2E NOT VERIFIED** | Unit/script checks passed where run. Connected DB is **Supabase-hosted** — not used for test transactions. Local `gemstone_bizref_verify` requires `PGPASSWORD` (not available in this session). |
| 3 — Fresh-start reset | **Plan & tooling prepared; EXECUTION STOPPED** | New read-only manifest script. Existing `execute-clean-shop-reset-6b5.mjs` reviewed — **do not run** until backup + explicit approval. |

---

## Database identity (safe metadata only)

From workspace `.env` resolution (host/database only — **no credentials printed**):

| Field | Value |
|-------|--------|
| Configured `DATABASE_URL` host | `aws-1-ap-northeast-1.pooler.supabase.com` |
| Database name | `postgres` |
| Classification | **Supabase-hosted (treat as production-capable)** |
| `GEMSTONE_LOCAL_API` | not set in this check |
| Isolated verify DB | `127.0.0.1:5432` / `gemstone_bizref_verify` (use with `GEMSTONE_LOCAL_API=1` + local password) |

**Risk:** Running the dev API against `.env` `DATABASE_URL` points at remote Supabase. Do **not** use it for destructive tests or throwaway sales/purchases.

---

## Workstream 1 — Premium luxury redesign

### Applied in this pass

- **`artifacts/jewelry-shop/index.html`**: `class="dark"`, Cormorant Garamond + Inter.
- **`artifacts/jewelry-shop/src/index.css`**: Champagne-gold tokens, subtle radial background, `.mlj-display`, `.mlj-card`, `.mlj-gold-cta`.
- **`AppLayout`**: Existing `/logo.jpeg` watermark (unchanged).
- **`AppSidebar`**: Serif display for “Mavji Laxman”.
- **`dashboard.tsx`**: Prominent gold **Create a Bill** for owner and manager; manager quick grid aligned to gold/card style.
- **`components/ui/card.tsx`**: Uses `mlj-card` for consistent borders/shadows.

### Preserved

Auth, voice mic, label printing, APIs, i18n, business logic, routes — no mock data.

### Recommended follow-up (visual, non-breaking)

Apply `mlj-card` / gold accents to list pages (products, sales, purchases, customers), table headers, dialog footers, and empty states — mostly className passes, not logic changes.

---

## Workstream 2 — E2E testing

### Automated results (this session)

| Check | Result |
|-------|--------|
| `scripts/test-ui-polish.mjs` | **14/14 PASS** |
| `scripts/test-voice-input-eligibility.mjs` | **38/38 PASS** |
| `scripts/test-csrf-origin.mjs` | **ALL PASS** |
| `scripts/test-i18n-coverage.mjs` | **PASS** |
| `artifacts/jewelry-shop` `npm run typecheck` | **PASS** |
| `artifacts/jewelry-shop` `npm run build` | **PASS** |
| `artifacts/api-server` `npm run typecheck` | run in session (see console) |
| `scripts/test-business-reference-numbering.mjs` | **FAIL** (Node ESM `.ts` import resolution in this runner — use existing `tsx`/workspace test harness) |
| `scripts/fresh-start-readonly-manifest.mjs --target=local-verify` | **BLOCKED** (SCRAM — set `PGPASSWORD` / `.env.local`) |
| Live Chrome / physical printer | **NOT VERIFIED** |

### Workflow checklist (for isolated DB + manual QA)

Use **`GEMSTONE_LOCAL_API=1`** and **`gemstone_bizref_verify`** only, with fixture scripts under `scripts/` (e.g. `seed-fixture-apply-bizref-verify.mjs`, `run-business-ref-local-integration.ps1`).

#### A. Authentication & permissions

- [ ] Owner login (mobile + PIN)
- [ ] Manager / worker role routes (`ProtectedRoute`, API 403)
- [ ] Logout clears session
- [ ] Unauthorized API mutations rejected

#### B. Products & inventory

- [ ] CRUD product, search, images (resize/upload)
- [ ] Barcodes / display codes consistent
- [ ] Opening stock & adjustments → stock movements & reports
- [ ] Duplicate business reference prevention

#### C. Purchases

- [ ] Purchase + items + payments
- [ ] Outstanding balances
- [ ] Stock increases match receipt
- [ ] Validation / double-submit

#### D. Customers, sales, billing

- [ ] Customer CRUD
- [ ] Sale lines, totals, payments, stock deduction
- [ ] Invoice PDF/print (mock or device — **do not claim print without device test**)

#### E. Exchanges & returns

- [ ] Eligibility, quantities, settlement, stock reversal

#### F. Reports & staff

- [ ] Report totals vs known fixtures
- [ ] Attendance clock-in/out
- [ ] Staff delete rules (`test-staff-user-delete-rules.mjs` when DB available)

#### G. Technical

- [x] Frontend typecheck/build (this session)
- [ ] API integration suite with local verify DB
- [ ] Responsive layouts (manual)
- [ ] GU/HI strings on key flows (partially covered by i18n script)

### Defect fixes in this pass

No reproducible business-logic defects were found without a connected isolated DB or browser. UI/theme and reset-plan tooling only.

---

## Workstream 3 — Safe fresh-start reset

### STOP — no destructive operations run

- **`execute-clean-shop-reset-6b5.mjs` was NOT executed.**
- No TRUNCATE/DELETE against Supabase or local DB in this task.

### New tooling

**`scripts/fresh-start-readonly-manifest.mjs`** (read-only):

```text
node scripts/fresh-start-readonly-manifest.mjs --target=local-verify
# After explicit production review:
node scripts/fresh-start-readonly-manifest.mjs --target=configured --allow-configured-target
```

Writes `scripts/output/fresh-start-manifest.json` with:

- Public table list and row counts
- FK graph and **suggested delete order** (child-before-parent)
- User ids + roles only (no names/mobiles)
- `business_ref_counters` and sequence metadata
- Operator decisions flagged (manager account, audit logs, sessions, counters, storage)

### Backup procedure (before any reset — operator)

1. Confirm target via manifest (`target.tier` must match intent).
2. Supabase: project dashboard → backup / PITR (document timestamp).
3. Export: `pg_dump` (schema + data) to encrypted storage — **test restore on a clone**, not production.
4. Storage: bucket inventory for product images, avatars, bills (metadata counts in manifest helpers / dry-run audit).
5. Record: owner user id, counter namespaces, `.env` **keys present** (not values).

### Intended clean state (subject to your approval)

| Action | Proposal |
|--------|----------|
| Remove | Demo/test sales, purchases, customers, products, movements, exchanges, material lots, linked images — **allowlisted tables only** |
| Preserve | Schema, triggers, owner (id **1**), app config, owner avatar unless you approve removal |
| Review with you | Manager account, `audit_logs`, active `session` rows, `business_ref_counters` restart policy |
| Storage | Delete only objects tied to removed product/bill rows — never whole bucket blind wipe |

### Existing executor

`scripts/execute-clean-shop-reset-6b5.mjs` loads a fixed plan JSON (`scripts/reports/6B-5-clean-shop-reset-plan.json`) and an allowlisted table set. **Refresh plan from a new manifest** after re-querying counts; do not rely on stale snapshots.

Recommended gates before any future execute:

1. Manifest generated and reviewed
2. Backup verified restorable
3. Explicit `--execute` / env flag (add if missing) matching confirmed host+database
4. Dry-run summary printed and approved by owner
5. Post-reset checklist (below)

### Post-reset checklist (after approved execution only)

- [ ] Owner login
- [ ] Zero unexpected business rows (manifest counts)
- [ ] Counters at agreed starting values
- [ ] Create product → stock visible
- [ ] Create customer
- [ ] Purchase increases inventory correctly

---

## Files touched in this master task

- `artifacts/jewelry-shop/index.html`
- `artifacts/jewelry-shop/src/index.css`
- `artifacts/jewelry-shop/src/components/ui/card.tsx`
- `artifacts/jewelry-shop/src/components/AppSidebar.tsx`
- `artifacts/jewelry-shop/src/pages/dashboard.tsx`
- `scripts/fresh-start-readonly-manifest.mjs` (new)
- `scripts/test-ui-polish.mjs`
- `scripts/reports/production-readiness-master.md` (this file)

---

## What you should do next

1. **Visual QA** in Chrome on `http://127.0.0.1:23178/` — dashboard, login, one list page (not verified here).
2. **E2E on local verify DB**: set `.env.local` with `GEMSTONE_LOCAL_PGPASSWORD`, run API with `GEMSTONE_LOCAL_API=1`, run integration scripts — **never** against Supabase for test transactions.
3. **Reset**: run manifest against production with `--allow-configured-target` only after you review output; then decide backup + manager/audit/counter policy; only then consider `execute-clean-shop-reset-6b5.mjs`.
