# Render staging readiness checklist

Use a **separate Render web service** (or manual staging URL) with its **own** Supabase project or **non-production** database clone. Never point staging at `gemstone_bizref_verify` on localhost.

## A. Before first deploy (operator)

- [ ] Create Render **staging** service from `render.yaml` (do not reuse production secrets).
- [ ] Set env var **names** in Render dashboard (values never committed):
  - `DATABASE_URL` — staging Supabase pooler URI (not local verify DB)
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `SESSION_SECRET` — unique per environment
  - `NODE_ENV=production`
  - `PORT` — provided by Render at runtime; build uses `PORT=5173` + `BASE_PATH=/` per blueprint
- [ ] Confirm health check path: **`/api/healthz`**
- [ ] Take **`pg_dump -Fc`** of staging DB before first boot if DB already has data.
- [ ] Review uncommitted app changes; commit/tag a known revision before connect repo to Render.

## B. Database isolation

- [ ] After deploy, `GET /api/healthz` returns `status: ok` and `database` matches **staging** Postgres (not `gemstone_bizref_verify`).
- [ ] Staging `DATABASE_URL` host is Supabase/pooler — not `127.0.0.1`.
- [ ] Do **not** run `apply-business-reference-backfill.mjs --apply`, `execute-clean-shop-reset-*.mjs`, or E2E cleanup against staging until explicitly approved.

## C. Startup schema (first boot logs)

- [ ] API starts without schema fatal error.
- [ ] Logs show schema completion through **steps 105–111**:
  - `products.display_code`, `purchases.purchase_number`, `material_stock_lots.lot_code`
  - `business_ref_counters` table
  - Partial unique indexes on display/purchase/lot codes
- [ ] No duplicate-key failures on existing rows during index creation (if any, stop and plan backfill on clone).

## D. Authentication

- [ ] Owner login with staging credentials.
- [ ] Manager/worker roles reach expected routes (`/workers` for owner/manager).
- [ ] CSRF: same-origin mutations succeed; evil `Origin` blocked (covered by `scripts/test-csrf-origin.mjs` in CI/local).

## E. Products & business references

- [ ] Products list shows **GR/GP-style** staff references; **MLJ barcode** still shown for scan/print.
- [ ] Product detail: display code + barcode; QR/scan uses **barcode**, not display code alone.
- [ ] New product receives allocated `display_code` when create path runs (verify one create on staging).

## F. Purchases & lots

- [ ] Purchases list/detail prefer **PUR-####** when `purchase_number` set; legacy bill visible when different.
- [ ] Create purchase → `purchase_number` and stock/material movement **reference** align with PUR format.
- [ ] Material stock lots show **LOT-** codes when persisted.

## G. Inventory reports & exports

- [ ] Stock movements show **ADJ-####**, opening stock **OS-####** where applicable.
- [ ] Material opening **MOS-####**, material adjustments **MAD-####**.
- [ ] Inventory report export columns map display/purchase/lot refs (`inventoryExportFormat`).

## H. Barcode sale scanning

- [ ] New sale → add product by **MLJ barcode** scan/search (not display-code-only).
- [ ] Sold product quantity/status updates correctly.

## I. Label printing

- [ ] Barcodes page: preview/export (PDF/SVG/WePrint CSV) for a staging product.
- [ ] DTPWeb/local printer path tested only on shop LAN if used (optional on cloud staging).

## J. Staff deletion (staging smoke — disposable account only)

- [ ] Create **test worker** on staging; add attendance row.
- [ ] Owner deletes worker → user + attendance removed; sessions invalidated.
- [ ] Manager cannot delete owner/manager; self-delete rejected.
- [ ] Historical sales/bills/audit rows for deleted user **preserved** (audit may retain `user_id`).

## K. Post-staging decision gate

- [ ] Read-only audit: `node scripts/dry-run-test-data-audit.mjs` → `scripts/output/test-data-cleanup-dry-run.json`.
- [ ] Business-ref backfill: dry-run on **clone** only; apply only with written approval.
- [ ] Promote to production only after staging sign-off and fresh backup.

## Rollback

- Redeploy previous Render release; restore DB from snapshot if schema/backfill caused issues.
