# 6K — Sales Product Selection Fix

**Date:** 2026-09-24  
**Scope:** Fix New Sale “Find Product” to show/select existing products instead of opening the new-product creation sheet.

---

## 1. Root cause

After the 6G P0 in-bill product intake work, `/sales/new` had two problems:

1. **No browse list** — Existing products were only shown after an explicit name search (max 5 results). Barcode/ID modes had no list at all; the Find Product area showed only the search box and scanner controls.

2. **Create sheet opened too eagerly** — On failed barcode/ID lookup or camera scan miss, `openCreateProductSheet()` ran automatically for owner/manager. That opened **“Add Product to Bill”** (categories, item type, metal, purity, etc.), which users interpreted as the default Find Product behaviour.

The **“Add New Product”** button was correct, but the missing product list + auto-create fallback made selection of existing in-stock items (e.g. Ring with qty 4) effectively impossible without a successful exact scan.

---

## 2. Files changed

| File | Change |
|------|--------|
| `artifacts/jewelry-shop/src/lib/saleProductSelection.ts` | **New.** Filter/select helpers for sale product picker |
| `artifacts/jewelry-shop/src/pages/sales/new.tsx` | Load all products; show picker list; stop auto-opening create sheet |
| `artifacts/jewelry-shop/src/lib/i18n.ts` | `saleAvailableProducts`, `saleSearchProductsPh`, `salePcsAvailable` |
| `scripts/test-sale-product-selection.mjs` | **New.** Unit tests |
| `scripts/e2e-sales-product-selection.mjs` | **New.** E2E API verification |

**Unchanged:** `SaleAddProductSheet`, scanner components, sales API, pricing, invoices, permissions.

---

## 3. Existing-product selection flow

1. New Sale loads **`GET /api/products`** via `useListProducts`.
2. Find Product section shows:
   - Search input (barcode / name / ID modes)
   - Camera + USB/BT scanner (unchanged)
   - **Available Products** list (in-stock items when search is empty)
3. Typing filters the list live by mode:
   - **Name** — substring match on product name
   - **Barcode** — substring match on barcode
   - **ID** — substring match on product id
4. Tap/click a row → `applyProduct()` adds to bill (if selectable).
5. Search button / Enter:
   - Tries exact local match first
   - Barcode/ID falls back to existing API lookup
   - **No auto-open** of create sheet on miss — shows “no products found” toast instead

---

## 4. New-product creation flow

**Separate and unchanged:**

- Header button **“Add New Product”** → `SaleAddProductSheet` in `create` mode only.
- Out-of-stock product → manager may use **Add Stock** side action → `addStock` mode sheet (not full create form).

Failed search no longer opens the creation sheet.

---

## 5. Stock filtering behaviour

| State | Default list (empty search) | Search results | Selectable |
|-------|----------------------------|----------------|------------|
| `quantity > 0`, in stock | Shown | Shown | Yes — adds to bill |
| `quantity = 0` or sold | Hidden | Shown if match | No — “Out of stock”; manager gets Add Stock |

Cart-aware availability: if 4 pcs in stock and 2 already on bill, picker shows **2 pcs available**.

Server-side sale validation unchanged.

---

## 6. Tests

### Unit
```text
node scripts/test-sale-product-selection.mjs  → 10/10 PASS
node scripts/test-sale-stock-intake.mjs       → 13/13 PASS (regression)
```

Covers: default in-stock filter, name/barcode/id search, out-of-stock visibility in search, selectability rules, exact match helpers.

### E2E (disposable E2E-* data, cleaned up)
```text
node scripts/e2e-sales-product-selection.mjs  → 12/12 PASS
```

Covers: in-stock product in list API, picker filters (default/name/barcode/id), barcode lookup 200/404, zero-stock not selectable, in-stock selectable.

### Manual UI verification

Automated browser tests were not run. API + filter logic verified. **Manual check on `/sales/new`** recommended for:
- Desktop, 390×844, iPad — list scroll, tap-to-add, Add New Product button still opens create sheet only.

---

## 7. Typecheck

```text
npx tsc -p artifacts/jewelry-shop/tsconfig.json --noEmit
```

No errors in changed files (`sales/new.tsx`, `saleProductSelection.ts`).

---

## 8. Build

```text
npx vite build  (artifacts/jewelry-shop)  → PASS
```

---

## 9. Database impact

**None.** Read-only use of existing `GET /api/products` and barcode/id lookups.

---

## 10. Remaining issues

1. **Name search** matches product **name** field only (not item-type display names). Item-type labels still appear in the row via `productDisplayName`.
2. **List cap:** 50 products shown after filter/sort (in-stock first).
3. **No browser E2E** for tap-to-add in this task — API/filter coverage only.
4. **Large catalog:** All products loaded once on page mount; acceptable for current shop size; pagination not added.

---

## Summary

Find Product now shows a searchable **Available Products** list from existing inventory. Selecting an in-stock product adds it to the bill. **Add New Product** remains a separate explicit action and is no longer triggered by failed search/scans.
