# MLJ Production Readiness — Consolidated Report

**Date:** 2026-10-11 (session continuation)  
**Destructive reset:** NOT EXECUTED  
**Commit / push / deploy:** NONE  

---

## 1. UI rollout

### Completed this session
- **`MljPageLayout.tsx`**: `MljPageShell`, `MljPrimaryIconButton`, loading/error/empty/list/filter helpers.
- **Global CSS**: `.mlj-page-canvas`, `.mlj-page-inner`, `.mlj-page-title`, `.mlj-search-input`, table head/row gold hover.
- **Full shell migration**: Products, Sales, Exchanges list pages.
- **Canvas/title polish**: Customers, Purchases, Workers, Profile, Material stock, Barcodes, Attendance headers/gutters.
- **Prior pass retained**: Dashboard gold CTA, tokens, logo watermark, Card → `mlj-card`.

### Remaining visual gaps (non-breaking)
- Detail/new flows: `sales/new`, `sales/detail`, `products/detail`, `purchases/new`, `bills/*`, `reports.tsx` wizard, `login.tsx` (partial gold already).
- Bills index (custom layout + `BottomNav`).
- Dialog/dropdown internals — inherit shadcn; optional gold focus ring pass.
- **Live browser verification:** NOT PERFORMED in this environment.

---

## 2. Tests — exact names and results

| Test | Result |
|------|--------|
| `test-ui-polish.mjs` | **17/17 PASS** |
| `test-voice-input-eligibility.mjs` | **38/38 PASS** |
| `test-csrf-origin.mjs` | **ALL PASS** |
| `test-i18n-coverage.mjs` | **PASS** |
| `npm exec --prefix scripts tsx -- test-business-reference-numbering.mjs` | **ALL PASS** |
| `npm exec --prefix scripts tsx -- test-staff-user-delete-rules.mjs` | **PASS** (unit/contract) |
| `jewelry-shop` `npm run typecheck` | **PASS** |
| `api-server` `npm run typecheck` | **PASS** (prior session + workers pass) |
| `test-business-ref-local-integration.mjs` | **NOT RUN** — requires local `PGPASSWORD` + Postgres |
| `run-isolated-e2e-suite.ps1` | **NOT RUN** — interactive password prompt (use on your machine) |
| Live Chrome workflows | **NOT VERIFIED** |
| Physical label printer | **NOT VERIFIED** |

**ESM fix:** Run numbering via **`npm exec --prefix scripts tsx -- scripts/test-business-reference-numbering.mjs`** (not plain `node`).

**E2E runner added:** `scripts/run-isolated-e2e-suite.ps1` — prompts for password securely, targets `gemstone_bizref_verify` only.

---

## 3. Workflows verified vs blocked

| Area | Status |
|------|--------|
| Business reference numbering (pure logic) | **Verified** (tsx test) |
| Staff delete rules (contract) | **Verified** (tsx test) |
| CSRF / origin guard | **Verified** (mock HTTP) |
| Voice / UI polish / i18n | **Verified** (static/unit) |
| Auth, sales, purchases, stock, exchanges E2E | **BLOCKED** — no isolated DB connection in agent session |
| Reports vs fixtures | **BLOCKED** — same |
| Duplicate-submit / invoice print | **NOT VERIFIED** |

---

## 4. Reset target and row counts (read-only, 2026-10-11)

**Target tier:** `supabase-hosted`  
**Host:** `aws-1-ap-northeast-1.pooler.supabase.com`  
**Database:** `postgres`  

| Table (non-zero) | Rows |
|------------------|------|
| session | 31 |
| audit_logs | 13 |
| stock_movements | 12 |
| products | 10 |
| stock_adjustments | 10 |
| product_images | 7 |
| customers | 2 |
| users | 2 |
| sales | 1 |
| sale_items | 1 |
| payments | 1 |
| purchases | 1 |
| purchase_items | 1 |
| purchase_payments | 1 |
| material_stock_lots | 1 |
| material_lot_movements | 1 |
| opening_stock_records | 1 |
| business_ref_counters | 1 (namespace GR, last_value 2) |

Artifacts: `scripts/output/fresh-start-manifest.json`, `scripts/output/fresh-start-dry-run-plan.json`.

---

## 5. Backup status

| Step | Status |
|------|--------|
| Backup created | **NOT DONE** (operator action on Supabase / pg_dump) |
| Restore verified on clone | **NOT DONE** |
| Tooling | `prepare-fresh-start-reset-dry-run.mjs` documents requirements |

**Do not call backup “verified” until a restore drill succeeds on a disposable clone.**

---

## 6. Preserve vs delete (pending your approval)

### Preserve (default plan)
- Owner user **id 1** (role owner, active)
- Schema, triggers, app config, `.env` keys (not values)
- Owner avatar / approved storage (unless you approve removal)
- Application code and permissions model

### Operator decisions
- **Manager** user id **528** — retain or remove?
- **audit_logs** (13 rows) — retain for accountability or clear?
- **session** (31 rows) — invalidate all on reset?
- **business_ref_counters** (GR @ 2) — restart numbering policy?
- **Storage objects** linked to 7 product images — delete only with allowlisted DB rows

### Delete scope (when approved)
Allowlisted business tables in dependency order from manifest — sales chain, purchases, products, customers, movements, material lots, non-owner users, etc. **Not executed.**

---

## 7. Ready for real transactions?

**Not yet.** Ranked blockers:

1. **Critical:** Full E2E on isolated DB not completed; Supabase still holds test data — do not go live until reset approved + verified empty workspace.
2. **Critical:** Backup + restore drill not verified before any destructive reset.
3. **High:** Live browser QA of billing, stock, and permissions not performed here.
4. **High:** Operator decisions (manager, audit, sessions, counters, storage) unresolved.
5. **Medium:** UI polish incomplete on detail/new/bills/report flows.
6. **Low:** Physical printer not tested.

---

## New / updated tooling

- `scripts/fresh-start-readonly-manifest.mjs` — loads `.env` for `--target=configured`
- `scripts/prepare-fresh-start-reset-dry-run.mjs` — manifest + dry-run plan, no writes
- `scripts/run-isolated-e2e-suite.ps1` — local verify test battery

**Next command for you (local machine):**

```powershell
.\scripts\run-isolated-e2e-suite.ps1
```

Then refresh manifest before any reset:

```powershell
node scripts/prepare-fresh-start-reset-dry-run.mjs --target=configured --allow-configured-target
```
