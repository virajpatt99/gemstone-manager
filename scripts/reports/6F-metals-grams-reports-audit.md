# 6F — Metals, Grams, Inventory & Reporting Audit

**Project:** Gemstone Manager (`artifacts/jewelry-shop` + `artifacts/api-server`)  
**Date:** 2026-09-24  
**Scope:** READ-ONLY audit of product weight, purchases, material stock, ledgers, sales, exchanges, reports, UI labels, exports, rounding  
**Method:** Static code review of schemas, API routes, calculation libs, report SQL, and UI display — no DB changes, no test data inserted  
**Prior work referenced:** 6D navigation, 6E responsive cleanup

---

## A. Overall Status

### **NEEDS FIXES**

| Area | Status | Notes |
|------|--------|-------|
| **Product weight model** | Mostly correct | `products.weight` = per-piece net grams; `total = qty × weight` used consistently in inventory SQL |
| **Purchase flows (Material/Melt/Finished/Restock)** | Correct | `metalRate × net × pcs`; material lots store total grams; finished/restock update piece ledger |
| **Material stock & gram ledger** | Correct | `material_lot_movements` with `before + delta = after` (3 dp); full traceability chain |
| **Product stock ledger** | Correct (pieces only) | `stock_movements` with integer `before + delta = after`; no gram column by design |
| **Sales pricing & void restore** | Correct | `rate × net × pcs`; void restores pcs; voided sales excluded from sales stats |
| **Exchanges (inventory)** | Correct (qty only) | Return +qty / replacement −qty; original sale row untouched |
| **Inventory reports (API)** | Mostly correct | Product/material stock, movements, reconciliation SQL is sound |
| **Sales metal-stats reports** | **Incorrect grams** | `SUM(net_weight)` without `× pcs` undercounts multi-piece lines |
| **UI unit labeling** | Weak | Per-piece weight often shown without pcs/total; inventory table lacks unit suffixes |
| **Inventory summary UI** | Incomplete | API returns `totalProductWeight` but UI does not display it |
| **Real-shop piece counts** | Reliable | Scenarios A–D trace correctly through ledger + `products.quantity` |
| **Real-shop gram totals (inventory)** | Mostly reliable | Derived from current `qty × weight`; breaks if product weight edited retroactively |
| **Real-shop blocking?** | **No** for daily stock counts | **Yes** for trusting sales-tab gram totals when `pcs > 1` |

---

## B. Findings by Priority

### P0 — Unusable / Broken

**None identified** for piece-count inventory or material gram balances when standard flows (purchase → ledger → sale/void) are used.

Stock and material ledgers enforce integrity at insert time (`STOCK_LEDGER_INTEGRITY`, `MATERIAL_LEDGER_INTEGRITY`). Reconciliation report surfaces mismatches.

---

### P1 — Major Workflow / Data Trust Problems

#### P1-1 · Sales metal-stats gram totals omit `× pcs`

| Field | Detail |
|-------|--------|
| **API** | `GET /api/reports/metal-stats`, sales export |
| **File** | `artifacts/api-server/src/lib/reportStats.ts` (~lines 80–82, 106–108) |
| **Table** | `sale_items.net_weight`, `sale_items.pcs` |
| **Current** | `SUM(CAST(si.net_weight AS DECIMAL))` — sums per-piece weight only |
| **Expected** | `SUM(net_weight × pcs)` to match sale pricing and historical bills |
| **Example** | Sell 3 rings at 2.5g each → reports show **2.5g** sold, not **7.5g** |
| **Fix** | Multiply by `COALESCE(si.pcs, 1)` in all weight aggregates; update export SQL similarly |
| **Scope** | Central (`reportStats.ts`) |

#### P1-2 · Product list UI shows per-piece weight without quantity context

| Field | Detail |
|-------|--------|
| **Route** | `/products` |
| **File** | `artifacts/jewelry-shop/src/pages/products/index.tsx` (~line 140) |
| **Current** | Displays `{product.weight}g` only |
| **Expected** | When `quantity > 1`, show e.g. `8 pcs · 2g/pc · 16g total` |
| **Example** | 8 earrings at 2g each shown as **"2g"** — shop staff may think total stock is 2g |
| **Fix** | Add pcs and `qty × weight` total in list/detail headers |
| **Scope** | UI |

#### P1-3 · Inventory summary hides total product grams

| Field | Detail |
|-------|--------|
| **API** | `GET /api/reports/inventory-summary` |
| **UI** | `artifacts/jewelry-shop/src/components/InventoryReportsPanel.tsx` (~lines 198–217) |
| **Current** | API returns `totalProductWeight`; UI shows product count + pieces + material grams only |
| **Expected** | Summary card: **"Finished stock: X g"** alongside pieces |
| **Example** | Owner sees material grams (112.500 g) but not finished jewellery grams (e.g. 16 g from Scenario A) |
| **Fix** | Display `summary.totalProductWeight` with `g` suffix in summary grid |
| **Scope** | UI |

#### P1-4 · Stock ledger tracks pieces only — gram history not auditable per movement

| Field | Detail |
|-------|--------|
| **File** | `artifacts/api-server/src/lib/stockLedger.ts`, `routes/sales.ts`, `routes/exchanges.ts` |
| **Table** | `stock_movements` (integer qty only) |
| **Current** | Sale/exchange/void record `quantity_delta` in **pieces**; no gram snapshot |
| **Expected** | Either gram delta per movement, or documented that grams = `qty_delta × product.weight_at_time` |
| **Example** | Product weight edited from 2g → 2.5g after sales; stock-movements report cannot explain gram discrepancy |
| **Fix** | Store optional `weight_per_piece` + `weight_delta` on stock movements, or block weight edits when ledger exists |
| **Scope** | Central (schema + ledger) — design decision |

#### P1-5 · Exchange returned/replacement weight is documentary — not validated against product

| Field | Detail |
|-------|--------|
| **File** | `artifacts/api-server/src/routes/exchanges.ts`, `lib/exchangePricing.ts` |
| **Tables** | `exchange_returned_items.weight`, `exchange_replacement_items.weight` |
| **Current** | Inventory moves by **quantity only**; weight fields stored for invoice/history |
| **Expected** | Weight should match `products.weight` (or sale line snapshot) within tolerance |
| **Example** | Return 1 pc listed as 5g when product is 2g/pc — stock qty correct, gram reports wrong |
| **Fix** | Validate weight against product/sale line at confirm; or derive from product weight |
| **Scope** | API validation |

---

### P2 — Significant Friction / Misleading Reports

#### P2-1 · Finished-product-trace mixes historical filter with current qty/weight

| Field | Detail |
|-------|--------|
| **File** | `artifacts/api-server/src/lib/inventoryReports.ts` `queryFinishedProductTrace` (~318–349) |
| **Current** | Filters by `products.created_at`; returns **current** `quantity` and `total_weight` |
| **Expected** | Historical trace should snapshot qty at creation or label "current values" |
| **Fix** | Add column `as_of_current: true` or filter disclaimer in UI |

#### P2-2 · Exchanges report includes draft exchanges without stock movements

| Field | Detail |
|-------|--------|
| **File** | `inventoryReports.ts` `queryExchangesReport` |
| **Current** | No `status = 'confirmed'` filter |
| **Expected** | Report either filters confirmed only or adds `status` column prominently |
| **Fix** | Default filter to confirmed; show status in UI |

#### P2-3 · No confirmed-exchange reversal

| Field | Detail |
|-------|--------|
| **File** | `routes/exchanges.ts` |
| **Current** | Confirm is final; no `exchange_void` movement type |
| **Expected** | Ability to reverse mistaken exchange stock effects |
| **Fix** | New void flow mirroring sale void |

#### P2-4 · Inventory report table lacks unit labels

| Field | Detail |
|-------|--------|
| **File** | `InventoryReportsPanel.tsx` `renderCell`, `colLabel` |
| **Current** | Raw numbers; `weight_per_piece` / `total_weight` headers from snake_case; no `invCol_*` i18n keys defined |
| **Expected** | Columns labeled "Weight/pc (g)", "Total (g)", "Qty (pcs)" |
| **Fix** | Add i18n keys + unit suffixes in `renderCell` |

#### P2-5 · Dual purchase systems (`purchases` vs `purchase_bills`)

| Field | Detail |
|-------|--------|
| **Files** | `routes/purchases.ts` vs `routes/purchase-bills.ts` |
| **Current** | Inventory-integrated purchases vs standalone scrap bills |
| **Expected** | Single mental model for shop staff |
| **Fix** | UI/docs clarifying which route affects inventory |

#### P2-6 · GST invoice line weights vs footer totals

| Field | Detail |
|-------|--------|
| **File** | `artifacts/jewelry-shop/src/lib/gst-invoice.ts` |
| **Current** | Line columns show per-piece gross/net; footer sums `× pcs` |
| **Expected** | Clear "per pc" label on line columns |
| **Fix** | Label columns "Net (per pc)" / show line total weight |

#### P2-7 · XLSX export filename ignores server date suffix

| Field | Detail |
|-------|--------|
| **Files** | `inventory-reports.ts` export handler; `InventoryReportsPanel.tsx` (~line 155) |
| **Current** | Server sends `{type}_{from}_to_{to}.xlsx`; client saves `{type}.xlsx` |
| **Expected** | Consistent dated filenames |
| **Fix** | Parse `Content-Disposition` or pass dates to download name |

#### P2-8 · Exchanges XLSX serializes JSON columns as strings

| Field | Detail |
|-------|--------|
| **File** | `inventory-reports.ts` `rowsToSheet` |
| **Current** | `returned_items` / `replacement_items` exported as JSON strings |
| **Expected** | Flattened columns for Excel analysis |
| **Fix** | Pre-process rows before export |

#### P2-9 · Product weight parsing inconsistent precision

| Field | Detail |
|-------|--------|
| **Files** | `productHelpers.parseWeight` vs `weightMath.roundWeight3` |
| **Current** | Product CRUD accepts unrounded weights; material flows use 3 dp |
| **Example** | Product weight 2.1234g stored; reports round to 3 dp inconsistently |
| **Fix** | Apply `roundWeight3` on product create/update |

#### P2-10 · `opening_stock_manual` flag logic is confusing

| Field | Detail |
|-------|--------|
| **File** | `inventoryReports.ts` `queryProductStock` (~lines 66–74) |
| **Current** | `true` when qty>0 and **zero** stock_movements rows |
| **Expected** | Flag products added without ledger (data integrity issue) |
| **Note** | Redundant subquery for `opening_stock` movement type |

---

### P3 — Minor / Informational

| ID | Finding | Location |
|----|---------|----------|
| P3-1 | HSN not on products; invoices default `7113` | `gst-invoice.ts` |
| P3-2 | No stored selling price — always rate-driven at sale | `products` schema |
| P3-3 | GST 3% flat; CGST/SGST display split 50/50 on invoice only | `gst-invoice.ts`, `saleCalculation.ts` |
| P3-4 | Material refinement wastage stored but not a separate ledger row | `material-refinements.ts` |
| P3-5 | `parseLedgerWeight` exported but unused | `stockLedger.ts` |
| P3-6 | Draft exchange blocks sale void (even unconfirmed) | `sales.ts` void guard |
| P3-7 | Historical bill on exchange confirm may use stale draft date | `exchanges.ts` confirm |
| P3-8 | Dashboard shows no gram totals (counts/revenue only) | `dashboard.tsx` |
| P3-9 | Stickers show per-piece weight only | `stickerProduct.ts` |
| P3-10 | Sales detail shows `netWeight` + `pcs` separately (acceptable) | `sales/detail.tsx` ~187 |

---

## C. Metal/Gram Calculation Map

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         PURCHASE (POST /purchases)                          │
├─────────────────┬─────────────────┬──────────────────┬──────────────────────┤
│ Material / Melt │ Finished        │ Restock          │ purchase_bills       │
│ pcs × net → lot │ new product     │ existing product │ (standalone, no      │
│ total grams     │ qty += pcs      │ qty += pcs       │  inventory link)     │
│ material lot    │ weight = net/pc │ weight unchanged │                      │
│ purchase_material│ purchase_restock│ purchase_restock │                      │
└────────┬────────┴────────┬────────┴────────┬─────────┴──────────────────────┘
         │                 │                 │
         ▼                 │                 │
┌────────────────────┐     │                 │
│ MATERIAL STOCK LOT   │     │                 │
│ remaining_net_wt   │     │                 │
│ (total grams)      │     │                 │
└────────┬───────────┘     │                 │
         │                 │                 │
    ┌────┴────┐            │                 │
    ▼         ▼            │                 │
 opening   refinement      │                 │
 (grams)   input→output    │                 │
           wastage=Δ       │                 │
    │         │            │                 │
    └────┬────┘            │                 │
         ▼                 │                 │
 finished_product_         │                 │
 consumption               │                 │
 (−grams, +product pcs)    │                 │
         │                 │                 │
         └────────┬────────┘                 │
                  ▼                           │
         ┌─────────────────┐                  │
         │ PRODUCT         │◄─────────────────┘
         │ quantity (pcs)  │
         │ weight (g/pc)   │
         │ total = qty×wt  │
         └────────┬────────┘
                  │
         ┌────────┴────────┐
         ▼                 ▼
    opening_stock      SALE (−pcs)
    manual_adjustment  sale_void (+pcs)
    purchase_restock   exchange_return (+pcs)
                       exchange_replacement (−pcs)
                  │
                  ▼
         ┌─────────────────┐
         │ REPORTS         │
         │ product-stock:  │
         │  qty, wt/pc,    │
         │  total_weight   │
         │ material-stock: │
         │  remaining g    │
         │ stock-movements:│
         │  pcs only       │
         │ material-moves: │
         │  grams          │
         │ metal-stats:    │
         │  ⚠ wt missing ×pcs
         └─────────────────┘
```

**Pricing formulas (sales & purchases):**

| Component | Formula |
|-----------|---------|
| Metal value | `metalRate × netWeight_per_piece × pcs` |
| Making (fixed) | `charge × pcs` (sales/finished) or flat (material/melt) |
| Making (%) | `metalValue × pct / 100` |
| Taxable | `metalValue + making` |
| GST (sales) | `taxable × 0.03` |
| GST (purchase material/melt) | `0%` |
| Line total | `taxable + gst` (money rounded 2 dp) |
| Material consumption | `roundWeight3(weight_per_piece × quantity)` |

---

## D. Report-by-Report Audit Table

| Report | Endpoint | Source Tables | Qty (pcs) | Grams | Current vs Historical | Void Handling | Opening | Adjustments | Material | Exchange |
|--------|----------|---------------|-----------|-------|----------------------|-----------------|---------|-------------|----------|----------|
| **inventory-summary** | `/reports/inventory-summary` | `products`, `material_stock_lots`, `purchases`, `stock_movements` | `totalPiecesInStock` (qty>0) | `SUM(qty×weight)`, material `remaining_net_weight` | **Current snapshot** | Net in live qty | Included in totals | In qty | Aggregate material g | In qty |
| **product-stock** | `/reports/product-stock` | `products`, `stock_movements` subq | `quantity` | `weight_per_piece`, `total_weight=qty×wt` | Current | Live qty post-void | `opening_stock_manual` flag | Not flagged | Trace FKs only | Not shown |
| **material-stock** | `/reports/material-stock` | `material_stock_lots`, `purchases`, `material_refinements` | N/A | `original_weight`, `remaining_weight` | Current | N/A | Via `lot_origin` | In remaining | Full | N/A |
| **stock-movements** | `/reports/stock-movements` | `stock_movements`, `products` | delta/before/after | **None** | Historical (IST date) | `sale_void` rows shown | Filterable | `manual_adjustment` | `purchase_restock` | `exchange_return/replacement` |
| **material-movements** | `/reports/material-movements` | `material_lot_movements`, lots | `pcs_delta` optional | delta/before/after g | Historical (IST) | N/A | `material_opening_stock` | `material_adjustment` | All types | N/A |
| **purchases-report** | `/reports/purchases-report` | `purchases`, `purchase_items` | `pcs` | `net_weight`, `total=pcs×net` | By `purchase_date` | No void filter | Via intakeType | N/A | Creates lots | N/A |
| **purchase-payables** | `/reports/purchase-payables` | `purchases` | None | None | Open balances + date | N/A | N/A | N/A | N/A | N/A |
| **refinements-report** | `/reports/refinements-report` | `material_refinements`, lots | None | input/output/wastage g | Historical (IST) | N/A | N/A | N/A | Full | N/A |
| **finished-product-trace** | `/reports/finished-product-trace` | `products`, lots, refinements | **Current** qty | **Current** total | Filter: `created_at` | Current qty | Lineage FKs | N/A | Source lot | N/A |
| **exchanges-report** | `/reports/exchanges-report` | `exchanges`, items, sales | JSON qty | JSON weight | By `exchange_date` | Sale void blocked at create | N/A | N/A | N/A | All statuses |
| **reconciliation** | `/reports/reconciliation` | products + stock_mov; lots + mat_mov | qty match | 0.001g tolerance | Current integrity | Should match if void OK | Manual flag | Surfaces mismatch | Material mismatch | Should align |
| **inventory-export** | `/reports/inventory-export` | Same as above | Same | Same | Same | Same | Same | Same | Same | Same |

**Not in inventory module:** Sales tab `GET /api/reports/metal-stats` (`reportStats.ts`) — revenue + **buggy** weight totals.

---

## E. Area-by-Area Verification

### 1. Product Weight

| Field | Storage | Display / Calc |
|-------|---------|----------------|
| Quantity (pcs) | `products.quantity` | List badge, detail, reports |
| Per-piece net weight | `products.weight` (numeric 10,3) | List `{weight}g`, detail, stickers |
| Per-piece gross | `products.gross_weight` (text) | Detail, sales stone display |
| Total weight | **Derived** `qty × weight` | `inventoryReports`, opening-stock UI |
| Metal / purity | `metal_type`, `purity` | Everywhere |
| HSN | **Not stored** | Invoice default `7113` |
| Selling price | **Not stored** | Computed at sale from metal rate |
| Making charge | `making_charge`, `making_charge_type` | Product detail → sale prefill |
| GST | Sale-time only | 3% of taxable |

**Key files:** `lib/db/src/schema/products.ts`, `productHelpers.ts`, `weightMath.ts`, `products/new.tsx`, `products/detail.tsx`, `products/index.tsx`

---

### 2. Purchases

| Intake | pcs | Weight semantics | Inventory effect |
|--------|-----|------------------|------------------|
| **Material** | Line pcs | `net_weight` = per-piece; lot total = `pcs × net` | `material_stock_lots` + `purchase_material` ledger |
| **Melt** | Same as material | Same | Same (`intake_type = melt`) |
| **Finished** | Line pcs | Per-piece on new product | `products.quantity += pcs`, `purchase_restock` |
| **Restock** | Line pcs | Uses existing product weight | `quantity += pcs`, `purchase_restock` |

**Key files:** `routes/purchases.ts`, `lib/purchaseCalculation.ts`, `routes/purchase-bills.ts` (non-inventory)

---

### 3. Material Stock

| Flow | Gram tracking |
|------|---------------|
| Opening | `material_opening_stock` +lot with total grams |
| Purchase material/melt | Lot `original = remaining = pcs × net` |
| Refinement | `refinement_input` (−), `refinement_output` (+), wastage = input − output |
| Finished product | `finished_product_consumption` (−grams), product +pcs |
| Adjustment | `material_adjustment` ±delta |

**Traceability:** `products.source_material_lot_id`, `source_refinement_id`, `source_purchase_item_id` → reports join back to purchase bill.

**Key files:** `material-stock.ts`, `material-opening.ts`, `material-refinements.ts`, `material-finished-products.ts`, `material-adjustments.ts`, `materialLedger.ts`, `materialLotHelpers.ts`

---

### 4. Stock Ledger

**Product movements (`stockLedger.ts`):**

| Type | Delta sign | Verified |
|------|------------|----------|
| `opening_stock` | + | ✓ |
| `purchase_restock` | + | ✓ |
| `sale` | − | ✓ |
| `sale_void` | + | ✓ |
| `exchange_return` | + | ✓ |
| `exchange_replacement` | − | ✓ |
| `manual_adjustment` | ± | ✓ |

Integrity: `quantityBefore + quantityDelta === quantityAfter` (strict integer).

**Material movements (`materialLedger.ts`):**

| Type | Verified |
|------|----------|
| `material_opening_stock` | ✓ |
| `purchase_material` | ✓ |
| `refinement_input` / `refinement_output` | ✓ |
| `finished_product_consumption` | ✓ |
| `material_adjustment` | ✓ |

Integrity: `roundWeight3(before + delta) === roundWeight3(after)`.

---

### 5. Sales

- Pricing: `saleCalculation.ts` ↔ `sales/new.tsx` (mirrored).
- Persisted amounts on `sale_items` with per-piece `net_weight`, `gross_weight`.
- Stock: `quantity -= pcs`; ledger `sale`.
- Void: restores pcs; `sale_void` ledger; status → `voided`; excluded from `ACTIVE_SALE_STATUSES`.
- Historical bill weight: `Σ(net × pcs)` (`sales.ts` ~360–363).
- Invoice: `invoiceFromSavedSale` uses stored line values.

---

### 6. Exchanges

- Original `sales` / `sale_items` **never updated** on confirm.
- Stock: returned +qty, replacement −qty (if `productId` set).
- Weight on exchange items: stored, summed for historical bill; **not used for inventory**.
- Replacement without `productId`: financial only, no stock deduction.
- No exchange void/reversal.

---

### 7–9. Reports, UI, Exports

See Sections D and P1/P2 findings above.

**UI labeling examples:**

| Location | Display | Risk |
|----------|---------|------|
| Products list | `2g` | Per-piece only — **confusing with qty>1** |
| Sales new | `2.5g × 3 pc × ₹rate` | **Clear** |
| Sales detail | `2.5g · 3 pcs` | Acceptable |
| Inventory table | `weight_per_piece`, `total_weight` bare numbers | **No unit suffix** |
| Inventory summary | Material g shown; product g hidden | **Incomplete** |
| Sales reports tab | `fmtW()` with ` g` | **Wrong value when pcs>1** |

**Exports:** Same SQL as JSON endpoints (`inventory-reports.ts`); exchanges JSON columns stringify in XLSX.

---

### 10. Real-Shop Scenario Traces (Code Only)

#### Scenario A — Buy 10 gold earrings 2g each; sell 2; expect 8 pcs / 16g

| Step | Code path | Result |
|------|-----------|--------|
| Purchase finished 10×2g | `purchases.ts` finished → `products.weight=2`, `quantity=10`, `purchase_restock +10` | 10 pcs, 2g/pc |
| Sell 2 pcs | `sales.ts` → `quantity=8`, ledger `sale −2` | 8 pcs |
| product-stock report | `total_weight = 8 × 2 = 16g` | **✓ Correct** |
| inventory-summary | `totalPieces=8`, `totalProductWeight=16` | **✓ API correct** (UI hides product g) |

#### Scenario B — Buy 5 silver 10g each; sell 1; void; expect 5 pcs / 50g

| Step | Code path | Result |
|------|-----------|--------|
| Finished purchase | qty=5, weight=10 | 5 pcs |
| Sell 1 | qty=4, ledger `sale −1` | 4 pcs |
| Void sale | `sale_void +1`, qty=5 | **✓ 5 pcs restored** |
| metal-stats | Sale excluded after void | **✓ Revenue correct** |
| total_weight | 5 × 10 = 50g | **✓ Correct** |

#### Scenario C — Material 20 pcs × 5g = 100g; refine/consume part

| Step | Code path | Result |
|------|-----------|--------|
| Material purchase | `computeTotalMaterialConsumption(5, 20) = 100g` lot | 100g lot |
| Refine 40g → 38g output | input −40, output +38, wastage 2g stored | 60g remaining on source; 38g new lot |
| Finished product 3×2g | consumption 6g from lot | 54g remaining (if from source lot) |
| material-stock report | `remaining_weight` per lot | **✓ Traceable via ledger** |

#### Scenario D — Exchange sold item for different weight item

| Step | Code path | Result |
|------|-----------|--------|
| Original sale | Unchanged in DB | **✓ Historical sale preserved** |
| Return 1 pc | `exchange_return +1` to returned product | Qty restored |
| Replacement 1 pc (different weight) | `exchange_replacement −1` from replacement product | Qty deducted |
| Exchange item weights | Stored on `exchange_*_items.weight` | Documentary only |
| Stock-movements | Shows exchange types | **✓ Pcs correct** |
| Gram totals | From current `product.weight × qty` | **⚠ Misleading if exchange weights ≠ product weights** |

---

### 11. Rounding

| Domain | Precision | Mechanism |
|--------|-----------|-----------|
| Grams (material) | 3 dp | `roundWeight3`, `weightToDbString` |
| Grams (products) | Stored as-is | `parseWeight` — **no forced 3 dp** |
| Money | 2 dp | `roundMoney` |
| GST | 2 dp per line | `taxable × 0.03` then round |
| Sale header total | 2 dp | Sum of rounded line totals |
| Material ledger check | 3 dp | Rounded before compare |
| Stock ledger check | Integer | Exact |
| Reconciliation tolerance | 0.001g | Material mismatch flag |

**Minor drift risk:** Sum of rounded line GST vs `roundMoney(sum of unrounded taxables)` — mitigated by server validation on submitted totals.

---

## F. Explicit Answers

### Are metal and gram calculations currently reliable enough for real shop data?

**Partially yes.**

- **Material stock grams:** Yes — ledger-enforced, 3 dp, traceable from purchase through refinement to finished product.
- **Finished product piece counts:** Yes — sale, void, exchange, purchase, and adjustment flows maintain consistent `products.quantity` with ledger integrity checks.
- **Finished product gram totals (current stock):** Yes **if** `products.weight` is accurate and unchanged — computed as `quantity × weight` in inventory SQL.
- **Sales-tab gram statistics:** **No** when any sale line has `pcs > 1` (P1-1).
- **Exchange gram fields:** Documentary only — do not drive inventory (P1-5).

### Are the inventory reports currently reliable enough for real shop data?

**Mostly yes**, with caveats:

- **Trust for daily stock:** `product-stock`, `material-stock`, `stock-movements`, `material-movements`, `reconciliation` — **reliable** for pcs and material grams.
- **Do not trust for sales weight analytics:** Use `metal-stats` only after fixing P1-1.
- **Use with caution:** `finished-product-trace` (historical date, current qty), `exchanges-report` (includes drafts).

### Is there any issue that could cause the dashboard/reports to show incorrect grams or stock?

| Issue | Affects | Severity |
|-------|---------|----------|
| Sales `metal-stats` missing `× pcs` | Reports → Sales tab gram columns | **P1 — wrong grams** |
| `totalProductWeight` not shown in inventory UI | Under-reporting finished grams to user | **P1 — hidden data** |
| Product list shows per-piece weight only | Staff misread total grams | **P1 — UX/confusion** |
| Product weight edit after movements | Retroactive change to `total_weight` in reports | **P2** |
| Exchange weight not tied to product weight | Exchange reports vs stock grams | **P2** |
| Dashboard | No gram display at all | **P3 — omission only** |

**Piece counts on dashboard/product screens:** Reliable assuming normal flows and no manual DB edits.

---

## G. Recommended Fix Order (Informational — Out of Scope for This Audit)

1. **P1-1** — Fix `reportStats.ts` weight SQL (`× pcs`).
2. **P1-3** — Show `totalProductWeight` in inventory summary UI.
3. **P1-2** — Product list/detail total gram display.
4. **P1-5** — Exchange weight validation at confirm.
5. **P1-4** — Design decision: gram snapshots on stock ledger or lock weight edits.
6. **P2** — Report labeling, exchange report filters, export improvements.

---

## H. Key File Index

| Purpose | Path |
|---------|------|
| Weight math | `artifacts/api-server/src/lib/weightMath.ts` |
| Sale pricing | `artifacts/api-server/src/lib/saleCalculation.ts` |
| Purchase pricing | `artifacts/api-server/src/lib/purchaseCalculation.ts` |
| Sales API | `artifacts/api-server/src/routes/sales.ts` |
| Purchases API | `artifacts/api-server/src/routes/purchases.ts` |
| Material flows | `artifacts/api-server/src/routes/material-*.ts` |
| Stock ledger | `artifacts/api-server/src/lib/stockLedger.ts` |
| Material ledger | `artifacts/api-server/src/lib/materialLedger.ts` |
| Exchange routes | `artifacts/api-server/src/routes/exchanges.ts` |
| Inventory reports SQL | `artifacts/api-server/src/lib/inventoryReports.ts` |
| Sales reports SQL | `artifacts/api-server/src/lib/reportStats.ts` |
| Report routes | `artifacts/api-server/src/routes/inventory-reports.ts` |
| Inventory UI | `artifacts/jewelry-shop/src/components/InventoryReportsPanel.tsx` |
| Sales reports UI | `artifacts/jewelry-shop/src/pages/reports.tsx` |
| GST invoice | `artifacts/jewelry-shop/src/lib/gst-invoice.ts` |
| Product schema | `lib/db/src/schema/products.ts` |
| Sale items schema | `lib/db/src/schema/sales.ts` |

---

**End of audit — no code, database, or business logic was modified.**
