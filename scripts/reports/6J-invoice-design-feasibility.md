# 6J — Custom Invoice Design Feasibility Review

**Date:** 2026-09-24  
**Scope:** READ-ONLY review — no code, database, or calculation changes  
**Design assets reviewed:** Front tax invoice + back terms/care/bank page (MAVJIBHAI LAXMANBHAI JEWELLERS)  
**Question:** Can the uploaded artwork be used as the visual template while overlaying real invoice data from the existing application?

---

## A. Current Invoice Architecture

### Single source of truth

All GST sale/exchange invoice HTML generation lives in one frontend module:

| Component | Path | Role |
|-----------|------|------|
| Invoice HTML builder | `artifacts/jewelry-shop/src/lib/gst-invoice.ts` | `buildInvoiceHtml()`, `printGSTInvoice()`, snapshot mappers |
| Invoice labels (EN/GU/HI) | `artifacts/jewelry-shop/src/lib/invoice-i18n.ts` | Static label strings |
| Amount in words | `artifacts/jewelry-shop/src/lib/amount-in-words.ts` | EN + Gujarati number-to-words |
| Purity display | `artifacts/jewelry-shop/src/lib/purity.ts` | Line-item purity labels |
| Product display names | `artifacts/jewelry-shop/src/lib/itemDisplay.ts` | Localized item names |

Purchase bills use a **separate** inline print template in `artifacts/jewelry-shop/src/pages/bills/purchase-new.tsx` — **not** part of this GST invoice path.

### Data model (`InvoiceSnapshot`)

Defined in `gst-invoice.ts`:

```typescript
InvoiceSnapshot {
  invoiceNo, date,
  customer: { name, mobile?, address?, city? },
  items: InvoiceItem[],
  metalRate, subtotal, gst, total,
  advancePaid, remaining, paymentMethod,
  documentType?, originalSaleRef?, exchangeOriginalValue?, ...
}

InvoiceItem {
  name, purity?, metalType?, pcs,
  grossWeight, netWeight, metalRate?, metalValue,
  makingChargeAmount, taxableValue, gstAmount?, lineTotal?, hsnCode?
}
```

Financial values are **already computed** before snapshot creation:

| Stage | Where | Notes |
|-------|-------|-------|
| Live bill (new sale) | `sales/new.tsx` + shared `saleCalculation.ts` rules | Client computes; server validates on POST |
| Saved sale reprint | `invoiceFromSavedSale()` in `gst-invoice.ts` | Reads persisted sale + line items |
| Exchange reprint | `invoiceFromExchange()` in `gst-invoice.ts` | Reads exchange replacement items |

GST rule (unchanged today): **3% per line** on taxable value (metal + making), split **CGST 1.5% + SGST 1.5%** on print; IGST line shown as `-` (intra-state assumption).

### Shop constants (hard-coded in `gst-invoice.ts`)

- Name, address, phone, GSTIN `24AUPPP9571N1ZL`, state Gujarat — **matches uploaded front design**
- `BANK` constant is **empty** (front footer bank block renders blank placeholders)
- Assets referenced: `logo.jpeg` ( **not present in repo** ), `bis-logo.png` (present in `public/`)

### Current layout

- One HTML document, one `.page` div
- CSS `@page { size: A4 portrait; margin: 8mm; }`
- Semantic HTML tables (header, customer, items, totals, signatures)
- **No second page**, no background artwork, no absolute positioning overlay

---

## B. Current Print / Preview Flow

```
┌─────────────────────────────────────────────────────────────────┐
│  Sales/new.tsx (after POST /api/sales succeeds)                 │
│    buildInvoiceSnapshot() → InvoiceSnapshot                     │
│    setShowInvoicePreview(true)                                  │
│    iframe srcDoc={buildInvoiceHtml(snap, lang)}  ← PREVIEW      │
│    Print button → printGSTInvoice(snap, lang)                   │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  printGSTInvoice() — gst-invoice.ts                             │
│    html = buildInvoiceHtml(sale, lang)   ← SAME HTML as preview │
│    window.open("", "_blank")                                    │
│    win.document.write(html)                                     │
│    User clicks embedded "Print Invoice" → window.print()        │
└─────────────────────────────────────────────────────────────────┘

Also invoked from:
  • sales/detail.tsx — reprint saved sale (no iframe preview today)
  • exchanges/detail.tsx — exchange replacement invoice
```

### Preview vs print parity

**Yes, by design:** both paths call `buildInvoiceHtml()` with the same `InvoiceSnapshot`. The only difference is container (iframe vs popup window) and popup-blocker behaviour on mobile.

### Print triggers

| Entry point | Preview | Print |
|-------------|---------|-------|
| `sales/new.tsx` | iframe after sale complete | `printGSTInvoice()` |
| `sales/detail.tsx` | none | `printGSTInvoice()` only |
| `exchanges/detail.tsx` | none | `printGSTInvoice()` only |

---

## C. Can the Uploaded Design Be Integrated?

### **YES** — with presentation-layer work only

The existing architecture is well suited to a **template swap**:

1. `buildInvoiceHtml()` is already the single renderer for preview and print.
2. `InvoiceSnapshot` already carries the core financial and line-item fields the front design needs.
3. Calculations can remain untouched — only **where and how values are drawn** changes.
4. The back page is **fully static** (Gujarati terms, care icons, bank details) — ideal as a fixed second page with no data binding.

Integration means: **approved artwork as page background + positioned text/table overlay**, not printing a blank form image.

---

## D. Recommended Implementation Approach

### Phase 1 — Assets and calibration (before coding)

1. Export final print-ready assets to `artifacts/jewelry-shop/public/invoices/`:
   - `invoice-front.png` (or WebP + PNG fallback)
   - `invoice-back.png`
2. Target spec: **A4 portrait at 300 DPI** → **2480 × 3508 px** (or vector PDF converted to high-res PNG).
3. Produce a **field map** (spreadsheet or annotated PNG) with `%` or `mm` coordinates for every data slot on the front page.
4. Decide business rules for optional fields (see Section H and recommendation below).

### Phase 2 — Template HTML (presentation only)

Replace the current table-based layout inside `buildInvoiceHtml()` with:

```
Page 1 (.invoice-page-front)
  ├── background-image: url(invoice-front.png)  [print-color-adjust: exact]
  └── absolutely positioned overlay layer
        ├── header fields (invoice no, date, state, GSTIN)
        ├── customer block (name, address, mobile, …)
        ├── item grid (fixed row positions OR hybrid table with transparent cells)
        ├── totals block (net, CGST, SGST, IGST, total, paid, balance)
        ├── amount in words box
        ├── payment block
        └── signature areas (leave blank for physical sign)

Page 2 (.invoice-page-back)
  ├── page-break-before: always
  └── background-image: url(invoice-back.png)  [static, no overlays]
```

Use `@page { size: A4 portrait; margin: 0; }` for full-bleed artwork, or keep minimal margins if artwork already includes safe zones.

### Phase 3 — Snapshot enrichment (display-only, no calculation change)

Extend `InvoiceSnapshot` / `InvoiceItem` with **optional display fields** only:

| Design field | Data source today | Action |
|--------------|-------------------|--------|
| Item Code / Barcode | Available in `sales/new.tsx` `buildItems()` but **dropped** from snapshot | Add `barcode?` to `InvoiceItem`; map from product barcode or `MLJ########` fallback |
| Sales Person | `soldByName` in UI + API `enrichSale()` | Add `salesPerson?` to snapshot |
| Customer ID | `customer.id` | Add optional `customerId?` |
| Order ID | Not on sales; only `historical_bills.order_id` | Show `-` or sale id unless business adds field later |
| Customer GSTIN | Not in `customers` table | Show blank unless schema extended later |
| Payment Status | Derivable from `advancePaid` / `remaining` / `total` | Compute label in renderer only |
| Reference No. | Not stored on sales | Blank or notes field if added later |
| TCS @ 0.1% | **Not calculated anywhere** | Show `-` or `0.00` without changing tax logic |

**Do not modify** `saleCalculation.ts`, POST `/api/sales` pricing validation, or GST formulas.

### Phase 4 — Multi-item policy

Uploaded front design has **~10 fixed item rows**. Recommended policy:

1. **Rows 1–10:** overlay data in fixed positions aligned to artwork grid.
2. **Row 11+:** either
   - **Option A (recommended):** additional front pages with same header + continuation table (page numbers “Continued…”), then totals only on last front page; **back page always last**; or
   - **Option B:** shrink font / row height (risky for print alignment); or
   - **Option C:** cap at 10 lines per bill (not acceptable for real shop).

### Phase 5 — Print reliability

1. Keep `print-color-adjust: exact` on backgrounds.
2. Add `-webkit-print-color-adjust: exact`.
3. Consider replacing `window.open` popup with **in-page hidden iframe print** (same HTML) to fix iOS Safari popup blocking — optional improvement, not required for desktop feasibility.
4. Physical calibration on target printer (A4, margins, “Background graphics” enabled).

---

## E. Files That Would Need Modification

| File | Change type | Estimate |
|------|-------------|----------|
| `artifacts/jewelry-shop/src/lib/gst-invoice.ts` | **Major** — new two-page template, overlay CSS, optional snapshot fields | ~250–450 lines rework |
| `artifacts/jewelry-shop/public/invoices/*` | **New assets** — front + back artwork | 2 files |
| `artifacts/jewelry-shop/src/pages/sales/new.tsx` | **Minor** — pass barcode, soldByName, customerId into snapshot | ~15–30 lines |
| `artifacts/jewelry-shop/src/lib/gst-invoice.ts` (`invoiceFromSavedSale`, `invoiceFromExchange`) | **Minor** — map soldByName, barcode from API items | ~20–40 lines |
| `artifacts/jewelry-shop/src/lib/invoice-i18n.ts` | **Optional** — labels for new fields (payment status, item code) | ~10–20 lines |
| `artifacts/jewelry-shop/src/pages/sales/detail.tsx` | **Optional** — iframe preview for parity with new sale flow | ~20 lines |
| `artifacts/jewelry-shop/src/pages/exchanges/detail.tsx` | **Optional** — preview iframe | ~20 lines |
| `artifacts/api-server/src/lib/saleItems.ts` | **Optional** — include `product.barcode` in enriched items (display only) | ~5 lines |

Possible new helper (optional): `artifacts/jewelry-shop/src/lib/invoice-template-layout.ts` — coordinate constants for field positions (keeps `gst-invoice.ts` readable).

---

## F. Files That Should NOT Be Modified

| Area | Files / modules | Reason |
|------|-----------------|--------|
| GST / pricing math | `artifacts/api-server/src/lib/saleCalculation.ts`, pricing sections of `sales/new.tsx` | User requirement: no calculation changes |
| Sale creation API | `artifacts/api-server/src/routes/sales.ts` (POST handler, validation) | Financial integrity |
| Stock / ledger | `stockLedger.ts`, sale void logic | Unrelated |
| Database schema | `lib/db/src/schema/*` | Not required for visual template (optional only if Customer GSTIN / Order ID needed later) |
| Purchase bill print | `bills/purchase-new.tsx` | Separate document type |
| Exchange business logic | `exchanges` routes and pricing helpers | Only snapshot **mapping** may change, not exchange math |

---

## G. Database / API Changes Required?

### For core custom design integration: **NO**

The front page can be rendered from existing sale snapshot data with minor **frontend mapping** extensions (barcode, sales person name, customer id).

### Optional (future, not blocking):

| Need | Change |
|------|--------|
| Customer GSTIN on invoice | Add column to `customers` + customer form |
| Order ID on invoice | Add column to `sales` or use external order system |
| Payment reference number | Add column or use `payments.notes` |
| TCS line with real value | New calculation rule — **would violate current “no calculation change” constraint** |

Back-page bank details are **already embedded in the uploaded back artwork** — no API needed unless you want editable bank info in admin settings later.

---

## H. Multi-Item Handling Recommendation

### Current behaviour

`buildInvoiceHtml()` renders **all items dynamically** in one HTML table — no row limit. Totals row aggregates pcs, gross weight, net weight, taxable value.

### Uploaded design constraint

Fixed **~10 visible rows** in the artwork grid.

### Recommendation

1. **Primary path:** Support up to 10 items on page 1 with pixel-mapped rows.
2. **Overflow:** Insert **continuation front page(s)** before the totals section:
   - Repeat minimal header (invoice no + “Continued”)
   - Additional item rows (same column layout)
   - Move totals / amount-in-words / payment / signatures to the **last front page only**
3. **Back page:** Always exactly **one** static page at the end (`page-break-before: always`).
4. **Exchange invoices:** Same rules; exchange metadata can sit in a small overlay box or continuation note.

Avoid scaling text below ~9px for fit — thermal/A4 laser readability suffers.

---

## I. A4 / Two-Sided Printing Approach

### A4 portrait support today

```css
@page { size: A4 portrait; margin: 8mm; }
html, body { width: 210mm; }
```

The engine already targets A4 portrait. For full-bleed artwork, switch to `@page { margin: 0 }` and size the page wrapper to `210mm × 297mm`.

### Two-page output in browser print

```html
<div class="invoice-page front">…</div>
<div class="invoice-page back" style="page-break-before: always">…</div>
```

| Scenario | Result |
|----------|--------|
| Desktop Chrome/Edge — Print to PDF | **Reliable:** Page 1 = front, Page 2 = back |
| Desktop — physical printer, duplex | User enables “Two-sided” / “Flip on long edge”; HTML order is correct |
| Print dialog “Background graphics” OFF | **Risk:** gold/marble artwork may print white — user must enable backgrounds |
| Margins “Default” vs “None” | May clip full-bleed art — test with “None” or custom |

**Manual duplex:** Print page 1 → flip paper → print page 2 is supported because pages are separate DOM blocks.

---

## J. Mobile / iPad Printing Considerations

| Topic | Current state | Impact on custom design |
|-------|---------------|-------------------------|
| Popup print | `window.open` in `printGSTInvoice()` | **Blocked on iOS Safari** — toast `allowPopupsPrint`; preview iframe still visible on new sale screen |
| Preview on iPad | iframe `srcDoc` on `sales/new.tsx` only | Shows same HTML; height fixed 720px (partial scroll view) |
| Background graphics | iOS print sheet | User must enable background printing in share/print options |
| Color accuracy | Gold/marble gradients | `-webkit-print-color-adjust: exact` helps; physical result varies by printer |
| Duplex on iPad | AirPrint dependent | Many mobile printers lack auto duplex — manual two-pass likely |
| Field alignment | Absolute positioning | Different screen DPI does not affect print if sizes are in `mm`/`pt`; **print preview must be validated on device** |
| Gujarati on back | Static in artwork | **No font rendering risk** on page 2 |
| Gujarati amount in words (front) | `amount-in-words.ts` GU support exists | Ensure overlay font supports Gujarati Unicode (Noto Sans Gujarati or similar `@font-face`) |

**Recommendation:** Treat mobile print as **supported but secondary** — prioritize desktop/A4 laser calibration; optionally add iframe-based `window.print()` fallback (already noted in 6G audit P1-5).

---

## K. Risks and Limitations

| Risk | Severity | Mitigation |
|------|----------|------------|
| **Pixel-perfect alignment** | High | Field map + printer calibration; use mm-based layout; test PDF output |
| **Browser print margins** | High | `@page margin: 0`; artwork includes built-in margins; test Chrome print preview |
| **Background graphics disabled** | High | User education; `print-color-adjust: exact`; test with “Background graphics” on |
| **Image scaling / DPI** | Medium | Ship 300 DPI A4 assets; avoid upscaling low-res JPG |
| **>10 line items** | Medium | Continuation page strategy (Section H) |
| **TCS line on design** | Low | App does not compute TCS — display `-` unless business adds rule later |
| **Customer GSTIN / Order ID** | Low | Leave blank or omit until schema exists |
| **IGST always shown** | Low | Design shows IGST 3%; app uses CGST+SGST split — keep current split math, show IGST as `-` for intra-state |
| **Barcode column missing in snapshot** | Low | Add display mapping only |
| **Sales person shows “SELF”** | Low | Pass `soldByName` into snapshot |
| **`logo.jpeg` missing** | N/A for new design | Full front artwork replaces piecemeal logos |
| **Exchange invoice layout** | Medium | Extra exchange block needs placement on new template |
| **Popup blocked (iOS)** | Medium | iframe print fallback |
| **Preview iframe height** | Low | Increase height or scale-to-fit for long continuation pages |
| **Gujarati dynamic text (amount words)** | Medium | Embed web font in print HTML |
| **File size / load time** | Low | Compress PNG/WebP; lazy-load only at print time |

### Artwork resolution note

Source JPGs were provided via chat upload; exact pixel dimensions were not verified in-repo (assets not committed). Visually they are full A4 portrait designs. **Before implementation, confirm:**

- Minimum **2480 × 3508 px** at 300 DPI, or vector source
- Text boxes in artwork are clear of gradient/noise for readable overlays
- Safe zone ~5–8 mm from edges for typical printer non-printable area

---

## L. Estimated Implementation Scope (Code Changes, Not Time)

| Work package | Relative size |
|--------------|---------------|
| Asset placement + `@page` full-bleed setup | Small |
| Front page overlay template + CSS coordinate system | **Large** |
| Item row grid + totals positioning | **Large** |
| Back page static second sheet | Small |
| Snapshot field extensions (barcode, sales person, customer id, payment status label) | Small |
| Continuation pages for >10 items | Medium |
| `invoiceFromSavedSale` / exchange mapper updates | Small |
| Optional: iframe print fallback (mobile) | Small |
| Optional: preview on sale detail / exchange detail | Small |
| Physical printer QA iteration | **Manual effort (out of code scope)** |

**Overall code touch:** ~1 primary file heavily rewritten (`gst-invoice.ts`), ~2–4 secondary files lightly touched, 2 new public assets. **No database migration required** for MVP.

---

## Field Mapping: Uploaded Front Design ↔ Existing Data

| Design field | Available in app today | Notes |
|--------------|------------------------|-------|
| Invoice No. | `InvoiceSnapshot.invoiceNo` (`MLJ-000123`) | ✓ |
| Invoice Date | `InvoiceSnapshot.date` | ✓ formatted en-GB |
| State | Shop constant / customer state | Shop Gujarat used today |
| GSTIN | `SHOP.gstin` | ✓ matches design |
| Customer Name | `customer.name` | ✓ |
| Address | `customer.address`, `city` | ✓ |
| Mobile | `customer.mobile` | ✓ |
| Customer GSTIN | — | Blank |
| Customer State | — | Could use Gujarat default |
| Customer ID | `customer.id` at sale time | Needs snapshot field |
| Order ID | — | Blank unless added |
| S.No. | Row index | ✓ |
| Item Code / Barcode | In `buildItems()`, not snapshot | Needs mapping |
| Product Description | `item.name` + purity | ✓ |
| HSN | `7113` default | ✓ |
| Pcs | `item.pcs` | ✓ |
| Gr. Wt. / Net Wt. | `grossWeight`, `netWeight` | ✓ |
| Rate | `metalRate` per line or bill | ✓ |
| Making / Labour | `makingChargeAmount` | ✓ |
| Amount | `metalValue` | ✓ |
| Taxable Value | `taxableValue` | ✓ |
| Net Amount | `subtotal` | ✓ |
| CGST / SGST | `gst / 2` | ✓ |
| IGST | Not used (intra-state) | Show `-` |
| TCS | Not computed | Show `-` or `0.00` |
| Total Amount | `total` | ✓ |
| Amount Paid | `advancePaid` | ✓ |
| Balance Due | `remaining` | ✓ |
| Amount in words | `amountWordsCore(total, lang)` | ✓ EN/GU |
| Payment Mode | `paymentMethod` label | ✓ |
| Reference No. | — | Blank |
| Sales Person | `soldByName` in UI/API | Needs snapshot field |
| Payment Status | Derivable | Display-only |
| Signatures | Static labels on artwork | ✓ |

**Back page:** Fully static in artwork — terms (Gujarati), care instructions, Central Bank + Mercantile/HDFC details — **no data binding required.**

---

## Final Recommendation

### **CHANGES NEEDED BEFORE IMPLEMENTATION**

The integration is **technically feasible without altering financial calculations**, but the following should be resolved **before** coding starts:

1. **Final print-ready artwork files**
   - Export at A4 300 DPI (2480 × 3508 px) or provide vector masters
   - Commit-ready PNG/WebP paths agreed (`public/invoices/…`)
   - Optional: annotated field-position map from the designer

2. **Business decisions on design vs data gaps**
   - **TCS @ 0.1%:** confirm display as `-` / `0.00` (app does not calculate TCS)
   - **Customer GSTIN, Order ID, Payment Reference:** confirm blank is acceptable for MVP
   - **>10 items:** approve continuation-page strategy (recommended) vs other approach

3. **Print validation plan**
   - Target printer model(s) — desktop A4 laser / inkjet
   - Confirm operators will enable **Background graphics**
   - One physical proof with real sale data before rollout

4. **Optional pre-flight (recommended, not blocking)**
   - Decide whether to fix iOS popup print (iframe print) in the same delivery
   - Decide whether `sales/detail.tsx` should gain iframe preview like new sale flow

Once items 1–3 are confirmed, implementation can proceed as **presentation-only changes** to `gst-invoice.ts` and snapshot mapping — **no sale/GST/payment logic changes required**.

---

### Summary verdict

| Question | Answer |
|----------|--------|
| Can uploaded design be integrated with real data? | **YES** |
| Without changing calculations? | **YES** |
| Multi-page (front + back)? | **YES** — add second `.invoice-page` with `page-break-before` |
| A4 portrait? | **YES** — already supported; adjust margins for full bleed |
| Preview = print? | **YES** — same `buildInvoiceHtml()` |
| DB/API required for MVP? | **NO** |
| Ready to code immediately? | **NO** — artwork specs + overflow/TCS decisions needed first |

**After pre-implementation checklist → proceed to implementation.**
