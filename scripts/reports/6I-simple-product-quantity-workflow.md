# 6I — Simple Product Quantity Workflow

**Date:** 2026-09-24  
**Scope:** Simplify Product Detail / Edit Product quantity workflow while preserving stock ledger integrity.

---

## A. Files changed

| File | Change |
|------|--------|
| `artifacts/api-server/src/lib/productQuantityEdit.ts` | **New.** Quantity parse helper + ledger-safe quantity apply |
| `artifacts/api-server/src/routes/products.ts` | PATCH accepts `quantity` + `expectedQuantity`; records stock adjustment internally |
| `artifacts/jewelry-shop/src/lib/productQuantityValidation.ts` | **New.** Client-side integer quantity parse |
| `artifacts/jewelry-shop/src/pages/products/detail.tsx` | Removed Opening Stock / Adjust Stock buttons; editable Qty in edit form |
| `artifacts/jewelry-shop/src/lib/i18n.ts` | Added `productQuantityInvalid` (EN/GU/HI) |
| `scripts/test-product-quantity-edit.mjs` | **New.** Unit tests for quantity parsing |
| `scripts/e2e-product-quantity-edit.mjs` | **New.** E2E for edit-qty → ledger → sales |

**Not deleted:** opening-stock routes/pages, stock-adjustments routes/pages, DB tables, inventory reports.

---

## B. Product Detail changes

- **Removed** the two action buttons:
  - Opening Stock
  - Adjust Stock
- **Unchanged:** product name, metal, purity, weight cards, QR tag / print, barcode assign, sales history, owner edit/delete controls.
- **Current quantity** still displayed in the stats card (`Qty = N`).

Users are no longer routed to separate stock pages from Product Detail. Those pages and APIs remain available for other workflows / history.

---

## C. Edit Product changes

- **Qty** is now a normal editable numeric input (integer pieces, ≥ 0).
- Client validation rejects negatives and decimals before save.
- On save, sends `quantity` and `expectedQuantity` (stale-qty guard) with other product fields.
- Form layout unchanged (name, qty, barcode, weights, metal, purity, notes, cancel/save).

---

## D. How quantity changes are recorded internally

When `PATCH /api/products/:id` includes a changed `quantity`:

1. **Role check:** owner or manager only (403 for worker/customer).
2. **Parse:** non-negative whole number (`/^\d+$/`).
3. **Transaction:**
   - `SELECT … FOR UPDATE` on product row.
   - Optional stale check via `expectedQuantity`.
   - If delta ≠ 0:
     - Insert `stock_adjustments` row (`metadata.source = "product_edit"`).
     - Update `products.quantity` and `status` via `statusFromQuantity`.
     - Insert `stock_movements` with `movement_type = manual_adjustment`.
     - Write audit log (`stock_adjusted`).
4. Apply any other product field updates in the same transaction.

**Internal reason (fixed):** `Quantity updated in product edit`

No fake sales, purchases, or exchanges are created.

---

## E. Stock ledger impact

| Change | Ledger |
|--------|--------|
| 0 → 4 | `manual_adjustment`, delta **+4** |
| 3 → 10 | delta **+7** |
| 10 → 7 | delta **−3** |
| 7 → 0 | delta **−7** |

Verified in E2E against `stock_movements` (`quantity_before + quantity_delta = quantity_after`).

`stock_adjustments` table receives a matching row for each edit-driven change (same pattern as the standalone Adjust Stock page).

---

## F. Sales compatibility

E2E verified:

- Set qty **4** → sell **1** → qty **3**
- Attempt to sell **5** when qty **3** → **400** insufficient stock (existing server validation)
- Product immediately available for sale after quantity edit

Sales continue to decrement `products.quantity` and write `sale` movements as before.

---

## G. Tests

### Unit
```text
node scripts/test-product-quantity-edit.mjs     → 14/14 PASS
node scripts/test-stock-reason-validation.mjs   → 12/12 PASS
node scripts/test-sale-stock-intake.mjs       → 13/13 PASS
```

### E2E
```text
node scripts/e2e-product-quantity-edit.mjs           → 15/15 PASS
node scripts/e2e-opening-stock-adjustment.mjs        → 59/59 PASS (regression)
```

Covers: reject negative/decimal, worker forbidden, positive/negative deltas, stale qty, zero allowed, sales + oversell rejection, ledger integrity.

### Viewports (390×844 mobile, iPad/tablet, desktop)

UI change is limited to removing two buttons and swapping a read-only block for a standard number input inside the existing responsive edit panel. No new navigation or layout breakpoints. **Manual spot-check recommended** on target devices; automated viewport E2E not added for this scope.

---

## H. Typecheck

```text
npx tsc -p artifacts/api-server/tsconfig.json --noEmit
npx tsc -p artifacts/jewelry-shop/tsconfig.json --noEmit
```

**jewelry-shop:** clean.  
**api-server:** pre-existing workspace TS errors (unrelated tables/types in material/opening routes). **No new errors introduced by 6I files**; esbuild production bundle succeeds.

---

## I. Build

```text
artifacts/api-server:  node ./build.mjs          → PASS
artifacts/jewelry-shop: npx vite build           → PASS
```

---

## J. Database / schema changes

**None.** Uses existing:

- `products.quantity`
- `stock_adjustments`
- `stock_movements`
- `audit_logs`

---

## K. Remaining limitations

1. **Material-origin products:** Opening Stock remains blocked for material-traceable products, but quantity edit via PATCH uses the stock-adjustment path and is **not** blocked. This is intentional for a simple owner edit flow; material weight traceability is unchanged.
2. **Manager vs owner UI:** Edit Product UI remains **owner-only**, but the API allows **manager** quantity changes (aligned with other inventory management endpoints).
3. **Standalone pages:** `/products/:id/opening-stock` and `/products/:id/stock-adjustment` routes still exist; only removed from Product Detail navigation.
4. **Product create:** Still creates masters at qty **0**; initial stock is set via Edit Product (records adjustment) or other flows (sales intake, purchases, etc.).
5. **Concurrent edits:** `expectedQuantity` stale guard returns **409** if quantity changed elsewhere between load and save.

---

## Summary

Product Detail no longer exposes Opening Stock or Adjust Stock. Owners edit quantity directly in Edit Product. Every quantity change updates `products.quantity` and records the correct delta in `stock_movements` (and `stock_adjustments`) without bypassing inventory accounting.
