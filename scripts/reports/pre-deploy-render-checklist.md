# Render deployment — smoke checklist (no deploy from CI/agent)

## Target verification

- Confirm Render service uses **production** `DATABASE_URL` (Supabase pooler or managed Postgres), not `gemstone_bizref_verify`.
- Set `SESSION_SECRET`, storage buckets (if Supabase storage), and shop-specific env from Render dashboard — never commit secrets.
- Run `startupSchema` via API boot on staging first; review logs for steps 105–111 (business refs) completing without error.

## Pre-deploy (staging clone recommended)

1. `npm exec --prefix scripts tsx -- scripts/apply-business-reference-backfill.mjs` (dry-run) against an isolated clone.
2. After operator approval: `--apply --require-isolated-clone` on clone only; then `scripts/verify-bizref-data-readonly.mjs`.
3. Run `scripts/test-business-ref-sequence-smoke-e2e.mjs` against verify DB.
4. Optional test-data cleanup: `scripts/dry-run-test-data-audit.mjs` then approved `scripts/execute-clean-shop-reset-6b5.mjs` **only** on confirmed test DB.

## Post-deploy smoke

- Login as owner; open Products (GR/GP codes + MLJ barcodes), Purchases (PUR-000n), Material Stock (LOT codes).
- Inventory reports: Stock Movements (ADJ-000n), Material Movements (purchase/lot columns).
- Create purchase → confirm `purchase_number` and movement `reference` match PUR-####.
- Barcode scan on sale flow still resolves MLJ barcode.
- Label print / WePrint CSV export unchanged.
- Staff: owner deletes test worker; manager cannot delete manager; list refreshes.

## Rollback

- Restore DB snapshot taken before backfill/cleanup.
- Redeploy previous Render release; do not force-push schema downgrades without DBA review.
