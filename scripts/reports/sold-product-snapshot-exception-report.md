# Sold-product historical correction — exception report (review package)

**Status:** Prepared for review. **No production SQL executed. No data modified.**

## Root cause (display drift)

Before this hotfix, `sale_items` already stored bill-time weights, making charges, purity, description, barcode, etc. However:

1. Catalogue identity columns (`product_name`, `category`, `item_type_key`, `origin_type`) were not persisted on the line.
2. Several read paths preferred live `products` for name/category (dashboard, customer purchases, sales reports).
3. `getSaleItems` joined live products even when a description snapshot existed, allowing catalogue renames to affect sold lists when description was empty.

## Fix going forward

- Startup schema steps 189–192 add snapshot columns.
- Sale create persists `productName` / `category` / `itemTypeKey` / `originType` at bill time.
- `getSaleItems` skips live catalogue join when any catalogue snapshot is present.
- Reports / dashboard / customer sales prefer sale-line snapshots.

## Historical correction policy

| Evidence source (priority) | Use for correction? |
|----------------------------|---------------------|
| `sale_items` bill-time columns (weights, making, purity, description, barcode, …) | Yes — authoritative |
| Original invoice HTML / payment records / audit logs | Yes — if independently verifiable |
| `historical_bills` (imported) | Yes — only when bill number + item unambiguously match |
| Current `products` catalogue | **No** — never invent or overwrite from live values |

## Safe automatic fill (proposed only)

Only when `sale_items.product_name` is null/blank **and** `sale_items.description` is present:

```sql
UPDATE sale_items
SET product_name = description
WHERE (product_name IS NULL OR TRIM(product_name) = '')
  AND description IS NOT NULL AND TRIM(description) <> '';
```

This does **not** change weights, making charges, purity, GST, payments, invoice numbers, or stock.

## Unsafe / exception classes (manual review)

1. **Legacy sales with no `sale_items` rows** — header-only era. Do not synthesize lines from live catalogue.
2. **Missing weights/making/purity on the line** — do not fill from live product.
3. **Identity conflict** — snapshotted name/weight differs from live (expected after catalogue edits; leave snapshot).
4. **Ambiguous historical_bills match** — leave as exception.

## How to generate the live exception list

Against a **review dump / approved read-only target** (not applied here):

```bash
set AUDIT_ALLOW_HOST_SUBSTRING=localhost
node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs ^
  scripts/audit-sold-product-snapshots-readonly.mjs
```

Outputs:

- `scripts/reports/sold-product-snapshot-exceptions-<stamp>.md`
- `scripts/reports/sold-product-snapshot-backfill-PROPOSED-<stamp>.sql` (ends in `ROLLBACK`)

## Migration required

Additive only (idempotent startup schema):

- `sale_items.product_name`
- `sale_items.category`
- `sale_items.item_type_key`
- `sale_items.origin_type`

No destructive migration. Existing rows keep NULL catalogue-identity columns until safe backfill is approved.

## Approval gate

Do not run backfill SQL on production until the generated exception report is reviewed and the proposed SQL is explicitly approved.
