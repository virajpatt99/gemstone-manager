# 6J — Real Invoice Artwork Verification (Read-Only)

**Date:** 2026-09-24  
**Scope:** READ-ONLY verification — no code, asset, or logic changes  
**Paths checked:**
- `artifacts/jewelry-shop/public/invoices/invoice-front.jpg`
- `artifacts/jewelry-shop/public/invoices/invoice-back.jpg`

---

## Summary

| Check | Result |
|-------|--------|
| Files exist at expected paths | **YES** |
| Valid image files | **YES** (JPEG) |
| A4 portrait aspect ratio | **YES** |
| Renderer references correct paths | **YES** |
| Front page 1 / back page final | **YES** (code) |
| Data overlaid on artwork | **YES** (code) |
| Preview = print renderer | **YES** |
| Business logic unchanged | **YES** (this task made no changes) |
| `jewelry-shop` typecheck | **PASS** |
| `jewelry-shop` build | **PASS** |
| Approved real artwork present | **NO — placeholders still on disk** |

**Verdict:** The invoice **renderer and build pipeline are correct**, but the files currently at the artwork paths are still the **development placeholders**, not the approved MAVJIBHAI LAXMANBHAI JEWELLERS design. Physical printing should **not** proceed until the real artwork replaces these files.

---

## 1. Artwork files found

Both files exist at the exact paths the renderer expects:

| File | Path | Exists |
|------|------|--------|
| Front | `artifacts/jewelry-shop/public/invoices/invoice-front.jpg` | Yes |
| Back | `artifacts/jewelry-shop/public/invoices/invoice-back.jpg` | Yes |

Build output also copies them to:

- `artifacts/jewelry-shop/dist/public/invoices/invoice-front.jpg`
- `artifacts/jewelry-shop/dist/public/invoices/invoice-back.jpg`

---

## 2. Image validity, dimensions, aspect ratio

Verified with Python PIL (read-only):

| File | Format | Bytes | Dimensions | Aspect ratio | Portrait | DPI metadata |
|------|--------|-------|------------|--------------|----------|--------------|
| `invoice-front.jpg` | JPEG | 57,848 | 1240 × 1754 px | 0.7070 | Yes | None embedded |
| `invoice-back.jpg` | JPEG | 56,882 | 1240 × 1754 px | 0.7070 | Yes | None embedded |

**A4 portrait reference ratio:** 210 ÷ 297 ≈ **0.7071**

Both files match A4 portrait proportions. Resolution is ~150 DPI equivalent (1240×1754), which is acceptable for initial printing but not high-DPI press quality.

### Visual content check (critical)

Visual inspection of the on-disk files shows they are **still placeholder templates**, not the approved shop artwork:

| File | Visible content |
|------|-----------------|
| Front | Cream page, gold side bars, centred text **“TAX INVOICE (front template)”**, footer **“Replace this file with approved artwork”** |
| Back | Cream page, gold side bars, centred text **“Gujarati terms / bank details (back template)”**, footer **“Replace this file with approved artwork”** |

**Expected approved front:** MLJ logo, marble header, BIS mark, full tax-invoice grid, customer block, item table, totals.  
**Expected approved back:** Gujarati terms, care icons, Central Bank + Marcantile bank details.

**Last modified timestamp:** both files show **2026-09-24 16:10** — consistent with placeholder generation during implementation, not a later replacement with approved PNG/JPG exports.

**Conclusion:** File names and paths are correct, but **content is not the approved artwork** the user intended to install.

---

## 3. Renderer file references

`invoice-template-layout.ts` defines:

```text
INVOICE_FRONT_ASSET = "invoices/invoice-front.jpg"
INVOICE_BACK_ASSET  = "invoices/invoice-back.jpg"
```

`gst-invoice.ts` loads them via:

```text
assetUrl(INVOICE_FRONT_ASSET)  →  {origin}/invoices/invoice-front.jpg
assetUrl(INVOICE_BACK_ASSET)   →  {origin}/invoices/invoice-back.jpg
```

There are **no other invoice background paths** in the renderer. Whatever JPEG exists at those `public/invoices/` paths is what preview and print will use. The renderer is **not** pointing at old placeholder paths elsewhere — it correctly resolves the two files above.

---

## 4. Front / back page order

From `gst-invoice.ts` (`buildInvoiceHtml`):

1. One or more **front pages** — each uses `<img class="invoice-bg" src="{frontBg}">` inside `.invoice-page-front`
2. **Final page** — `renderBackPage(backBg)` with `<img class="invoice-bg" src="{backBg}">` inside `.invoice-page-back`

CSS (`invoice-template-layout.ts`):

- `@page { size: A4 portrait; margin: 0; }`
- `.invoice-page { page-break-after: always; }` (last page excepted)

**Normal 1–10 item invoice:** Page 1 = front artwork + data overlays; Page 2 = back artwork only (static).

**11+ items:** Continuation front page(s) first, then back page always last.

Page order in code is **correct**.

---

## 5. Overlay vs flat replacement

Front page structure:

```html
<div class="invoice-page invoice-page-front">
  <img class="invoice-bg" src="…/invoice-front.jpg" />
  <div class="overlay">
    <!-- invoice no, customer, item table, totals, payment fields -->
  </div>
</div>
```

Back page structure:

```html
<div class="invoice-page invoice-page-back">
  <img class="invoice-bg" src="…/invoice-back.jpg" />
</div>
```

Invoice data is rendered as **absolutely positioned overlay fields and a transparent item table** on top of the front background. The artwork is **not** replaced by a blank form — data is overlaid. Back page uses artwork alone (no dynamic overlays), as designed.

---

## 6. Preview and print — same renderer

| Entry point | Mechanism |
|-------------|-----------|
| Preview (new sale) | `sales/new.tsx` → iframe `srcDoc={buildInvoiceHtml(snap, lang)}` |
| Print (new sale) | `printGSTInvoice()` → `buildInvoiceHtml()` → popup window |
| Print (saved sale) | `sales/detail.tsx` → `printGSTInvoice(invoiceFromSavedSale(...))` |
| Print (exchange) | `exchanges/detail.tsx` → `printGSTInvoice(invoiceFromExchange(...))` |

Both preview and print call **`buildInvoiceHtml()`** with the same `InvoiceSnapshot`. Same HTML, same asset URLs, same page order.

---

## 7. Business logic unchanged

This verification made **no modifications** to:

- Database schema or API routes
- GST, pricing, payment, stock, sales, or exchange calculation logic
- Invoice numbering
- `gst-invoice.ts` or `invoice-template-layout.ts` in this task

Only read-only inspection and build/typecheck were performed.

---

## 8. Build / typecheck

| Command | Result |
|---------|--------|
| `pnpm run typecheck` (jewelry-shop) | **PASS** |
| `pnpm run build` (jewelry-shop) | **PASS** |

Assets resolve correctly: Vite copies `public/invoices/*.jpg` into `dist/public/invoices/` on build.

---

## 9. Issues before physical printing

### P0 — Artwork not actually replaced

The files at the correct paths are **still placeholder templates**. Replace both JPEGs with the approved exports (same filenames) before any shop print run.

**How to confirm replacement succeeded:**

- Front should show MLJ branding, marble header, full invoice grid (not “front template” text)
- Back should show Gujarati terms, care icons, bank boxes (not “back template” text)
- File size will likely differ from 57,848 / 56,882 bytes
- `LastWriteTime` should update to replacement time

After replacement, run `pnpm run build` in `artifacts/jewelry-shop` (or restart dev server) so `dist/public/invoices/` picks up new files.

### P1 — Field alignment calibration

Overlay coordinates in `invoice-template-layout.ts` were tuned against placeholder dimensions. After installing **real** artwork, a **physical or PDF print proof** is required. Field positions may need adjustment (separate task — not done here).

### P1 — Print dialog settings

Operators must enable **Background graphics** in the browser print dialog. Without it, gold/marble artwork may print as white.

### P2 — Resolution

Current files are 1240×1754 (~150 DPI). Acceptable for office A4 laser; higher-resolution artwork (e.g. 2480×3508 at 300 DPI) can be substituted later using the same filenames.

### P2 — Mobile print

iOS Safari may still block `window.open` popups for print. Preview iframe on the sale-complete screen remains the fallback.

---

## 10. Recommended next step

1. **Replace** `invoice-front.jpg` and `invoice-back.jpg` with the approved real artwork (verify visually — no “template” text).
2. **Rebuild** or restart dev server.
3. **Print one test invoice** with real sale data; check field alignment against artwork boxes.
4. Only then schedule field-coordinate tuning if needed.

No renderer or logic changes are required for step 1 — only the two JPEG assets.
