# Render deployment — smoke checklist (no deploy from CI/agent)

This checklist is for the **production** service (`gemstone-manager` in `render.yaml`). Staging is a separate, manually created Render Free service with its own Supabase Free project and masked data. See `scripts/reports/phase7-staging-deployment-plan.md` and `scripts/reports/render-staging-readiness-checklist.md`. Never point the production service at staging, or staging at production.

## Target verification

- Production service: confirm it uses the **production** `DATABASE_URL` (Supabase pooler), not `gemstone_bizref_verify` and not the staging project.
- Set `SESSION_SECRET`, storage buckets (if Supabase storage), and shop-specific env from Render dashboard — never commit secrets.
- Boot the same commit on **staging** first. Staging logs must show `Schema initialization complete` with **`steps: 119`** (business refs 105–111, custom orders 112–117, HUID columns 118–119). `scripts/staging-schema-precheck-readonly.mjs` must exit 0 on the masked staging copy (11 boot-time unique indexes).
- Production backup, production deploy, commit and push each need separate approval (plan section 10).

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
