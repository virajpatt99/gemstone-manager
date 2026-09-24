# 6E — Responsive Cleanup Audit (Post-6D Navigation)

**Project:** Gemstone Manager (`artifacts/jewelry-shop`)  
**Date:** 2026-09-24  
**Scope:** READ-ONLY audit after 6D navigation redesign — no code, database, route, API, or permission changes  
**Method:** Static review of TSX/CSS/layout constants + spot browser checks at 375×812 and 1280×800  
**Prior audits referenced:** 6C (responsive), 6D (navigation)

---

## A. Overall Status

| Area | Status | Notes |
|------|--------|-------|
| **6D navigation (phone)** | Improved | 5 primary tabs + More Sheet; no owner 10-tab horizontal scroll |
| **6D navigation (md+)** | Working | Left sidebar; bottom nav hidden via `md:hidden` |
| **Centralized layout constants** | Partially adopted | CSS vars + `layoutConstants.ts` exist but **most pages still use hard-coded values** |
| **AppLayout spacing** | Minimal | `SidebarInset` does **not** apply mobile bottom padding (`MOBILE_NAV_CONTENT_CLASS` unused) |
| **Per-page bottom padding** | Inconsistent | 30+ pages still set their own `pb-*`; values range `pb-10` → `pb-32` |
| **Fixed/sticky footers** | Mixed | Purchase bill fixed (P0 from 6C) addressed; exchange/broadcast still problematic |
| **Safe area** | Partial | `.safe-area-bottom` on nav; inline `env()` in some footers; not unified |
| **Desktop/tablet layout** | Functional | Sidebar works; **mobile padding and fixed offsets persist on desktop** |
| **Phone usability** | Mostly usable | No new P0 blockers identified; several P1 overlap/spacing risks remain |
| **Real-shop blocking?** | **No** | App usable for daily shop work; P1 items are friction, not hard blockers |

---

## B. Critical Issues (P0 / P1)

### P0 — Unusable / Broken

**None identified in code review post-6D + purchase-bill footer fix.**

The previous P0 (`bills/purchase-new.tsx` save bar under bottom nav) was remediated with `fixed bottom-[calc(4.25rem+env(...))] z-[60]`. *Not re-verified in this pass; assumed fixed from prior session.*

---

### P1 — Major Workflow Problems

#### P1-1 · Customer broadcast WhatsApp bar hidden under bottom nav
| Field | Detail |
|-------|--------|
| **Route** | `/customers/broadcast` |
| **File** | `src/pages/customers/broadcast.tsx` (~line 458) |
| **Screen** | Phone 375×812, 390×844 |
| **Current** | Selected-customer action bar at `fixed bottom-6 z-40` |
| **Expected** | Bar fully visible and tappable above bottom nav (`z-50`) |
| **Cause** | z-index below nav; `bottom-6` (1.5rem) insufficient vs nav ~4.25rem + safe-area |
| **Fix** | `bottom-[var(--bottom-nav-total-height)]` or `calc(4.25rem + safe-area + gap)` + `z-[60]` |
| **Scope** | Page-level |

#### P1-2 · Exchange new confirm footer may overlap bottom nav
| Field | Detail |
|-------|--------|
| **Route** | `/exchanges/new` |
| **File** | `src/pages/exchanges/new.tsx` (~line 614) |
| **Screen** | Phone portrait; worse on iPhone with home indicator |
| **Current** | Save/Confirm bar at `fixed bottom-16` (4rem) when item selected |
| **Expected** | Footer clears nav (~4.25rem + safe-area ≈ 68–90px) |
| **Cause** | `bottom-16` is ~4px–20px short of nav top on common devices; no `z-index` elevation |
| **Fix** | Match `sales/new` pattern: `bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] z-[60]` |
| **Scope** | Page-level |

#### P1-3 · Sales detail header action overflow on narrow phones
| Field | Detail |
|-------|--------|
| **Route** | `/sales/:id` |
| **File** | `src/pages/sales/detail.tsx` (~lines 124–160) |
| **Screen** | 375×812 portrait |
| **Current** | Single `flex` row: Back, title, status badge, Exchange, Void, Print — no wrap |
| **Expected** | All actions reachable without horizontal clip |
| **Cause** | ~5–6 controls in one row; title/badge not in `min-w-0` flex child |
| **Fix** | `flex-wrap`, second action row, or overflow menu on `<md` |
| **Scope** | Page-level |

#### P1-4 · Insufficient bottom padding on several pages (nav overlap risk)
| Field | Detail |
|-------|--------|
| **Routes** | See Section F (`pb-10`, `pb-12`, `pb-24`) |
| **Screen** | Phone with bottom nav |
| **Current** | Last list items / buttons may sit under or flush with nav |
| **Expected** | ~7rem+ clearance or shared layout padding |
| **Cause** | Per-page `pb-*` lower than typical nav stack; `AppLayout` adds no mobile padding |
| **Fix** | Central: apply `MOBILE_NAV_CONTENT_CLASS` on `SidebarInset` **or** bump outlier pages |
| **Scope** | **Central** (preferred) + page outliers |

**Worst offenders:**

| File | Padding | Route |
|------|---------|-------|
| `my-purchases.tsx` | `pb-10` | `/my-purchases` |
| `bills/detail.tsx` | `pb-10` | `/bills/:id` |
| `bills/import.tsx` | `pb-10` | `/bills/import` |
| `bills/new.tsx` | `pb-12` | `/bills/new` |
| `bills/index.tsx` | `pb-24` | `/bills` |
| `dashboard.tsx` (worker) | `pb-24` | `/` (worker) |

#### P1-5 · Layout constants defined but not wired to footers
| Field | Detail |
|-------|--------|
| **Files** | `src/lib/layoutConstants.ts`, `src/index.css`; consumers still hard-code |
| **Screen** | All sizes |
| **Current** | `4.25rem` duplicated in `sales/new.tsx`, `bills/purchase-new.tsx`; CSS vars unused by TSX |
| **Expected** | Single source of truth; changes to nav height propagate automatically |
| **Cause** | 6D added constants but did not refactor existing footers |
| **Fix** | Import `BOTTOM_NAV_TOTAL_OFFSET` / use `var(--bottom-nav-total-height)` in all fixed footers |
| **Scope** | **Central** + 3 page files |

#### P1-6 · Fixed/sticky footers still offset for bottom nav on desktop (md+)
| Field | Detail |
|-------|--------|
| **Routes** | `/sales/new`, `/purchase-bills/new` |
| **Files** | `sales/new.tsx` (~922), `bills/purchase-new.tsx` (~467) |
| **Screen** | 1280×800, 1440×900 |
| **Current** | Submit/save bars offset `4.25rem` from bottom even though bottom nav is hidden |
| **Expected** | On `md+`, footers sit at bottom or use sticky within content |
| **Cause** | Offset not responsive to `md:hidden` nav |
| **Fix** | `max-md:bottom-[calc(...)] md:bottom-0` or sticky-only on desktop |
| **Scope** | Page-level (2 files) |

#### P1-7 · iOS live camera barcode scan unavailable (document only — do not fix in this task)
| Field | Detail |
|-------|--------|
| **Route** | `/sales/new` (and any `BarcodeCameraScanner` usage) |
| **File** | `src/components/BarcodeCameraScanner.tsx` (~line 27) |
| **Screen** | iPhone Safari |
| **Current** | `BarcodeDetector` gate → unsupported state |
| **Expected** | N/A for this cleanup task |
| **Cause** | Platform API limitation |
| **Fix** | Out of scope (separate task) |
| **Scope** | N/A |

#### P1-8 · Mobile print via popup (document only — do not fix in this task)
| Field | Detail |
|-------|--------|
| **Routes** | Sales detail print, sticker preview, bill print |
| **Files** | `lib/gst-invoice.ts`, `StickerPrintPreview.tsx` |
| **Screen** | iPhone Safari |
| **Current** | `window.open` often blocked |
| **Expected** | N/A for this cleanup task |
| **Fix** | Out of scope |
| **Scope** | N/A |

---

## C. Medium Issues (P2)

#### P2-1 · Global `pb-28`/`pb-32` excessive on desktop/tablet
| **Routes** | Most authenticated pages (Section F) |
| **Screen** | md+ (768px+), especially 1280×800 |
| **Current** | ~7–8rem empty bottom margin with no bottom nav |
| **Expected** | Normal page bottom padding on desktop (~1–2rem) |
| **Cause** | Mobile nav padding not gated with `max-md:` |
| **Fix** | Central: `AppLayout`/`SidebarInset` uses `max-md:pb-[var(--bottom-nav-total-height)]`; pages drop redundant `pb-28` over time |
| **Scope** | **Central** (phase 1), then page cleanup |

#### P2-2 · Inventory report tables require horizontal scroll on phone
| **Route** | `/reports` → Inventory tab |
| **File** | `src/components/InventoryReportsPanel.tsx` (~265–284) |
| **Screen** | 375–390px width |
| **Current** | `overflow-x-auto`, `whitespace-nowrap` on wide tables |
| **Expected** | Readable without tedious scrolling (card rows or column picker) |
| **Cause** | Desktop-style table in mobile container |
| **Fix** | Page/component-level responsive table pattern |
| **Scope** | Component-level |

#### P2-3 · Reports export month picker cramped
| **Route** | `/reports` |
| **File** | `src/pages/reports.tsx` (~294) |
| **Screen** | 375×812 |
| **Current** | `grid grid-cols-4` for 12 month buttons (`h-9`, `text-xs`) |
| **Expected** | Comfortable touch targets (~44px) |
| **Cause** | Fixed 4-column grid regardless of width |
| **Fix** | `grid-cols-3 sm:grid-cols-4` or scrollable row |
| **Scope** | Page-level |

#### P2-4 · `max-w-lg` / `max-w-3xl` + sidebar = narrow content column on desktop
| **Routes** | Material stock, purchases, bills subflows, exchanges |
| **Files** | See grep: `material-stock/*`, `purchases/*`, `bills/*`, `exchanges/*` |
| **Screen** | 1280×800+ |
| **Current** | Content capped at 512px inside sidebar inset (~256px sidebar + margins) |
| **Expected** | Wider usable column on laptop (optional `max-w-4xl` on `md+`) |
| **Cause** | Mobile-first `max-w-lg mx-auto` without responsive widening |
| **Fix** | Page-level `max-w-lg md:max-w-3xl` or layout wrapper |
| **Scope** | Page-level (many forms) |

#### P2-5 · Workers modal footers use mobile nav offset on desktop
| **Route** | `/workers` |
| **File** | `src/pages/workers.tsx` (~461, 553) |
| **Screen** | md+ |
| **Current** | Modal footer `pb-[calc(5.5rem+env(...))]` always |
| **Expected** | Reduced padding when bottom nav hidden |
| **Cause** | Hard-coded mobile offset without `max-md:` |
| **Fix** | `max-md:pb-[calc(...)] md:pb-5` |
| **Scope** | Page-level |

#### P2-6 · Bill PDF iframe fixed height
| **Route** | `/bills/:id` |
| **File** | `src/pages/bills/detail.tsx` (~303) |
| **Screen** | Phone landscape, tablet |
| **Current** | `iframe` `h-[500px]` |
| **Expected** | Responsive `min-h-[40vh] max-h-[70vh]` |
| **Cause** | Fixed pixel height |
| **Fix** | Page-level CSS |
| **Scope** | Page-level |

#### P2-7 · Sticker print preview very small on phone
| **Route** | `/barcodes` (dialog) |
| **File** | `src/components/StickerPrintPreview.tsx` (~218) |
| **Screen** | 375×812 |
| **Current** | Preview `transform: scale(0.55)` |
| **Expected** | Readable preview or pinch-zoom |
| **Cause** | A4 sheet scaled to fit |
| **Fix** | Component-level dynamic scale |
| **Scope** | Component-level |

#### P2-8 · `viewport maximum-scale=1` blocks pinch zoom
| **File** | `index.html` (line 5) |
| **Screen** | All mobile |
| **Current** | Zoom disabled |
| **Expected** | Accessible zoom for low-vision users |
| **Cause** | Meta tag |
| **Fix** | Central (one line) — accessibility trade-off |
| **Scope** | Central |

#### P2-9 · Filter chip rows use horizontal scroll
| **Routes** | `/products`, `/purchases`, `/bills` |
| **Files** | `products/index.tsx`, `purchases/index.tsx`, `bills/index.tsx` |
| **Screen** | Phone |
| **Current** | `overflow-x-auto` chip rows — usable but easy to miss off-screen filters |
| **Expected** | Visible filter affordance or wrap |
| **Cause** | Many category/status chips |
| **Fix** | Page-level UX polish |
| **Scope** | Page-level |

#### P2-10 · Workers modal / sheet height on phone landscape
| **Route** | `/workers` |
| **File** | `src/pages/workers.tsx` |
| **Screen** | 812×375 landscape |
| **Current** | Tall modals with internal scroll |
| **Expected** | Action buttons remain reachable |
| **Cause** | `max-h` not always constrained on landscape |
| **Fix** | Page-level modal sizing |
| **Scope** | Page-level |

#### P2-11 · Inconsistent `pb-*` across similar pages
| **Screen** | Phone |
| **Current** | Same page types use `pb-10`, `pb-24`, `pb-28`, `pb-32` interchangeably |
| **Expected** | Uniform clearance above nav |
| **Cause** | Incremental per-page tuning, no shared layout |
| **Fix** | Central layout padding + gradual page cleanup |
| **Scope** | **Central** |

---

## D. Low / Polish Issues (P3)

#### P3-1 · Hover-only visual states on touch devices
| **Files** | Many pages (`hover:border-primary/40`, etc.) |
| **Screen** | Phone/tablet touch |
| **Fix** | Add `active:` / `aria-current` equivalents where missing |

#### P3-2 · Bottom nav label size `text-[10px]`
| **File** | `BottomNav.tsx` |
| **Screen** | All phones |
| **Note** | Acceptable with 5 tabs; less critical after 6D |

#### P3-3 · Login / splash long shop name wrap
| **Route** | `/login` |
| **File** | `login.tsx` |
| **Screen** | 320px width |

#### P3-4 · Sales detail 3-column amount grid tight below 360px
| **File** | `sales/detail.tsx` (~199) |
| **Screen** | Very narrow phone |

#### P3-5 · More Sheet scroll for owner (6 secondary items)
| **File** | `NavMoreMenu.tsx` |
| **Screen** | Phone with keyboard open |
| **Note** | `max-h-[60vh]` — generally OK |

#### P3-6 · Sidebar brand text truncates when collapsed
| **File** | `AppSidebar.tsx` |
| **Screen** | md+ collapsed icon mode |
| **Note** | Expected shadcn behaviour; tooltips available |

#### P3-7 · Attendance / Barcodes / Material stock not in nav (by design)
| **Routes** | `/attendance`, `/barcodes`, `/material-stock/*` |
| **Note** | Reachable via dashboard/deep links only — not a regression from 6D |

---

## E. Hard-Coded Bottom-Nav Offsets Found

| File | Line (approx) | Expression | Purpose |
|------|---------------|------------|---------|
| `src/lib/layoutConstants.ts` | 2–7 | `4.25rem`, `env(safe-area-inset-bottom)` | **Defined but not imported by pages** |
| `src/index.css` | 71–73 | `--bottom-nav-height`, `--bottom-nav-total-height` | CSS vars (nav + footers could use) |
| `src/pages/sales/new.tsx` | 922 | `sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))]` | Record Sale submit bar |
| `src/pages/bills/purchase-new.tsx` | 467 | `fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))]` | Save / Save & Print bar |
| `src/pages/bills/purchase-new.tsx` | 289 | `pb-[calc(9.5rem+env(safe-area-inset-bottom,0px))]` | Page scroll padding |
| `src/pages/exchanges/new.tsx` | 614 | `fixed bottom-16` | Confirm exchange bar (**not aligned to 4.25rem pattern**) |
| `src/pages/workers.tsx` | 461, 553 | `pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]` | Modal footer clearance |
| `src/pages/customers/broadcast.tsx` | 458 | `fixed bottom-6` | WhatsApp selection bar (**insufficient**) |
| `src/components/NavMoreMenu.tsx` | 35 | `pb-[calc(1rem+env(safe-area-inset-bottom,0px))]` | Sheet safe-area (correct) |
| `src/components/BottomNav.tsx` | 35 | `safe-area-bottom` class | Nav padding via CSS var |

**Not using centralized constants:** all page-level offsets except NavMoreMenu pattern.

**Unused central helper:** `MOBILE_NAV_CONTENT_CLASS` in `layoutConstants.ts` — not applied in `AppLayout.tsx`.

---

## F. Pages Using Manual Bottom Padding (`pb-*`)

### `pb-28` (7rem — standard mobile nav clearance)

| File | Route(s) |
|------|----------|
| `attendance.tsx` | `/attendance` |
| `barcodes.tsx` | `/barcodes` |
| `customers/detail.tsx` | `/customers/:id` |
| `customers/index.tsx` | `/customers` |
| `customers/new.tsx` | `/customers/new` |
| `dashboard.tsx` | `/` (owner, manager branches) |
| `exchanges/detail.tsx` | `/exchanges/:id` |
| `exchanges/index.tsx` | `/exchanges` |
| `material-stock/adjust.tsx` | `/material-stock/:id/adjust` |
| `material-stock/index.tsx` | `/material-stock` |
| `material-stock/opening.tsx` | `/material-stock/opening` |
| `products/detail.tsx` | `/products/:id` |
| `products/index.tsx` | `/products` |
| `products/new.tsx` | `/products/new` |
| `products/opening-stock.tsx` | `/products/:id/opening-stock` |
| `products/stock-adjustment.tsx` | `/products/:id/stock-adjustment` |
| `profile.tsx` | `/profile` |
| `purchases/detail.tsx` | `/purchases/:id` |
| `purchases/index.tsx` | `/purchases` |
| `reports.tsx` | `/reports` |
| `sales/detail.tsx` | `/sales/:id` |
| `sales/index.tsx` | `/sales` |
| `workers.tsx` | `/workers` |
| `sales/new.tsx` | `/sales/new` (success screen wrapper only, line 428) |

### `pb-32` (8rem — long forms + fixed footers)

| File | Route(s) |
|------|----------|
| `customers/broadcast.tsx` | `/customers/broadcast` |
| `exchanges/new.tsx` | `/exchanges/new` |
| `material-stock/create-product.tsx` | `/material-stock/create-product` |
| `material-stock/detail.tsx` | `/material-stock/:id` |
| `material-stock/refine.tsx` | `/material-stock/refine` |
| `purchases/new.tsx` | `/purchases/new` |
| `sales/new.tsx` | `/sales/new` (main form, line 516) |

### `pb-24` (6rem — below recommended)

| File | Route(s) |
|------|----------|
| `bills/index.tsx` | `/bills` |
| `dashboard.tsx` | `/` (worker branch only) |

### `pb-12` (3rem — likely insufficient)

| File | Route(s) |
|------|----------|
| `bills/new.tsx` | `/bills/new` |

### `pb-10` (2.5rem — likely insufficient)

| File | Route(s) |
|------|----------|
| `my-purchases.tsx` | `/my-purchases` |
| `bills/detail.tsx` | `/bills/:id` |
| `bills/import.tsx` | `/bills/import` |

### Custom calc padding

| File | Route(s) | Value |
|------|----------|-------|
| `bills/purchase-new.tsx` | `/purchase-bills/new` | `pb-[calc(9.5rem+env(safe-area-inset-bottom,0px))]` |

### Pages with `min-h-screen` but no / minimal bottom padding

| File | Route(s) | Notes |
|------|----------|-------|
| `sales/detail.tsx` | loading state | `min-h-screen` only |
| `products/detail.tsx` | loading state | `min-h-screen` only |
| `login.tsx` | `/login` | No bottom nav (OK) |
| `not-found.tsx` | 404 | No bottom nav on unauthenticated |

**Total unique page files with manual bottom spacing: 35**

---

## Safe-Area Review

| Mechanism | Location | Used correctly? |
|-----------|----------|-----------------|
| `--bottom-nav-height: 4.25rem` | `index.css` | Defined; only nav indirectly benefits |
| `--safe-area-bottom: env(...)` | `index.css` | Defined |
| `--bottom-nav-total-height` | `index.css` | **Not referenced in TSX/Tailwind classes** |
| `.safe-area-bottom` | `index.css` + `BottomNav.tsx` | **Yes** — pads nav above home indicator |
| `layoutConstants.ts` | TS module | Duplicates CSS; **not imported by footers** |
| `MOBILE_NAV_CONTENT_CLASS` | `layoutConstants.ts` | **Unused** in `AppLayout` |
| Inline `env(safe-area-inset-bottom,0px)` | purchase-new, sales/new, workers modals, NavMoreMenu | Correct pattern where applied |
| `viewport-fit=cover` | `index.html` | **Missing** — safe-area env may be 0 on some iOS setups without it |

**iPhone recommendation:** Add `viewport-fit=cover` to meta + verify safe-area on notch devices. Pages with custom footers already include `env()` fallback.

---

## Navigation Spacing (Post-6D)

### Bottom navigation (phone)
- **Fixed** at `bottom-0 z-50`, hidden `md+` ✓
- **5 tabs** for staff — no horizontal overflow (verified 6D) ✓
- **More Sheet** with safe-area bottom padding ✓
- **Customer** retains 2-tab nav (Purchases, Profile) ✓

### Desktop sidebar (md+)
- shadcn `Sidebar` at 768px+ ✓
- `SidebarInset` wraps page content ✓
- **Issue:** Pages retain mobile `pb-28` inside inset → excess bottom whitespace (P2-1)
- **Issue:** Some pages use `max-w-lg` inside inset → double-narrow column (P2-4)
- Sidebar does not cause horizontal overflow; no content-under-sidebar overlap observed in code

### AppLayout gap
`AppLayout.tsx` does not apply mobile bottom padding — **all clearance still depends on per-page `pb-*`**. This was intentional in 6D to avoid doubling padding but leaves inconsistent outliers (`pb-10`) vulnerable.

---

## Device-Specific Notes

### Phone (390×844, 375×812)
| Check | Result |
|-------|--------|
| Bottom nav 5-tab layout | OK (6D verified) |
| More Sheet | OK |
| Horizontal page overflow | Unlikely globally; tables/filters scroll internally |
| Fixed footer overlap | **Risk:** broadcast, exchanges/new |
| Purchase bill save bar | Fixed in prior task (code shows correct offset) |
| Sales detail header | **Risk** on 375px |
| Dialogs/sheets | Bottom sheets generally OK; inventory tables scroll |

### Tablet (768×1024, 820×1180)
| Check | Result |
|-------|--------|
| Sidebar at 768px | Active (`md:` breakpoint) |
| Bottom nav | Hidden |
| Content width | Full inset width; forms often `max-w-lg` centered → empty margins |
| Tables | Same horizontal scroll as phone for inventory reports |
| `pb-28` on tablet | Unnecessary bottom gap (P2-1) |

### Desktop (1280×800, 1440×900)
| Check | Result |
|-------|--------|
| Sidebar + content | Functional |
| Fixed footers with 4.25rem offset | **Gap at bottom** (P1-6) |
| Mobile padding on desktop | **Excessive** `pb-28` (P2-1) |
| Print buttons | Desktop OK; mobile Safari separate issue |

---

## G. Recommended Implementation Order

### Phase 1 — Central layout (highest leverage, no 30-page rewrite yet)
1. Apply `MOBILE_NAV_CONTENT_CLASS` to `SidebarInset` in `AppLayout.tsx` (`max-md:` only).
2. Wire all fixed/sticky footers to `var(--bottom-nav-total-height)` / `layoutConstants.ts`.
3. Add responsive offsets: `max-md:bottom-[var(--bottom-nav-total-height)] md:bottom-0` on fixed footers.
4. Add `viewport-fit=cover` to `index.html` if iOS safe-area testing confirms need.

### Phase 2 — Known P1 page fixes (small diffs)
5. `customers/broadcast.tsx` — FAB position + z-index.
6. `exchanges/new.tsx` — footer offset aligned to nav constant.
7. `sales/detail.tsx` — header wrap / overflow menu.
8. Bump outlier padding: `pb-10`/`pb-12`/`pb-24` pages → rely on central layout or minimum `pb-28` equivalent.

### Phase 3 — Desktop/tablet polish
9. Gate page `pb-28`/`pb-32` with `max-md:` as pages are touched (or global reset in layout + remove redundant pb).
10. Responsive `max-w-lg md:max-w-3xl` on form-heavy pages.
11. `workers.tsx` modal footer — `max-md:` offset only.

### Phase 4 — Component/report UX (P2, separate tasks)
12. Inventory report mobile table view.
13. Reports month picker grid.
14. Sticker preview scale.
15. Bill PDF iframe height.

### Out of scope (explicitly deferred)
- iOS BarcodeDetector / printing implementation
- Navigation structure changes
- Report/barcode business logic

---

## Summary Counts

| Severity | Count |
|----------|------:|
| **P0** | **0** |
| **P1** | **6** (excluding P1-7/P1-8 which are documented out-of-scope platform limits) |
| **P2** | **11** |
| **P3** | **7** |

**Including out-of-scope platform items (P1-7, P1-8):** 8 P1 total documented.

### Does any issue block real-shop use?

**No.** The app remains usable for daily shop operations on phone and desktop after the 6D navigation redesign. Remaining issues cause friction (bottom content clipping on a few pages, exchange/broadcast footer overlap risk, cramped headers/tables, excessive desktop whitespace) but do not prevent core workflows: sales, products, customers, purchases, billing, and reports.

---

*End of audit. No code, database, routes, APIs, permissions, or business logic were modified.*
