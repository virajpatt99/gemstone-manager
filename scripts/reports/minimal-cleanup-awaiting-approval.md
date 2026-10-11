# Minimal test-data cleanup — awaiting approval

**Generated:** read-only dry-run (no deletes)  
**Revalidated:** 2026-10-11 — `verifiedCoreScopeReady: true`, `missingIdCount: 0`, `fkViolationCount: 0`  
**Target:** Supabase-hosted `postgres` (pooler ap-northeast-1) — fingerprint `host|5432|postgres`  
**Destructive execution:** NOT RUN  

---

## Backup status

| Step | Status |
|------|--------|
| `pg_dump` created | **NOT DONE** — run `.\scripts\prepare-pgdump-backup.ps1` locally |
| Restore verified on clone | **NOT VERIFIED** |
| Tooling | `prepare-pgdump-backup.ps1`, drill guide `scripts/reports/backup-restore-drill-procedure.ps1`, example `scripts/output/backup-restore-verification.json.example` |
| Guarded delete script | `scripts/execute-minimal-test-data-cleanup.mjs` (default dry-run; **not executed**) |

---

## Preserve (mandatory)

- Users: owner **id 1**, manager **id 528**
- All **audit_logs** (13), **session** (31)
- **business_ref_counters** (namespace GR) — do not auto-reset in minimal plan
- Schema, app config, owner avatar storage
- No changes to features, workflows, or permissions

---

## Proposed delete (FK-verified scope)

Source: `scripts/output/minimal-test-data-cleanup-dry-run.json`

| Entity | Count | IDs (summary) |
|--------|------:|---------------|
| products | 10 | 1585–1594 |
| customers | 2 | 397, 398 |
| sales | 1 | 928 |
| sale_items | 1 | 1056 |
| payments | 1 | 752 |
| stock_movements | 12 | 1834–1845 |
| stock_adjustments | 10 | 38–47 |
| opening_stock_records | 1 | 630 |
| product_images | 7 | 1–7 |

**Amounts (test sale chain):** sales total **₹166,118.40**; payments **₹166,118.40** (1 row each).

**Storage (review before delete):** 7 product image URLs under `/api/storage/products/...` — delete objects only with matching `product_images` rows after approval.

---

## Orphan records — NOT in auto-delete list (review)

**Verdict (revalidation):** `LIKELY_SAME_TEST_SESSION` — only purchase and only material lot in DB; FK purchase_item→lot 421; products 1585–1594 have **no** `source_purchase_item_id` from item 462. **Not auto-deleted.**

| Entity | ID | Notes |
|--------|-----|--------|
| purchase | 442 | bill `PUR-87282006`, ₹79,964.40 partial, 2026-10-05 |
| purchase_item | 462 | melt intake, `product_id` null |
| purchase_payment | 368 | linked to 442 |
| material_stock_lot | 421 | ~7.4g remaining |
| material_lot_movement | 457 | `purchase_material` → purchase 442 |

Include only with `--include-orphan-material-chain` after you confirm melt intake was test-only.

---

## Classification notes

- Products **1585–1594** have no TEST/E2E name prefix in DB; scope is **entire current catalog (10 rows)** per operator intent.
- Customers **397, 398** — no TEST markers; both customers in DB are in scope.
- **customer id 1** is not present (only 397, 398).

---

## Deletion order (when approved)

payments → sale_items → sales → (orphan purchase chain if approved) → material lot movements/lots (if approved) → stock_movements → stock_adjustments → opening_stock_records → product_images (+ storage) → products → customers

---

## Execute blocked until

1. Backup + restore drill verified  
2. You approve this manifest and orphan section  
3. Separate explicit approval to run a future **minimal delete script** (not `execute-clean-shop-reset-6b5.mjs` wholesale)
