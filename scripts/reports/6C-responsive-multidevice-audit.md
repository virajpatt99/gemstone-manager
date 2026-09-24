# 6C — Responsive & Multi-Device Compatibility Audit

**Project:** Gemstone Manager (`artifacts/jewelry-shop`)  
**Date:** 2026-09-24  
**Scope:** READ-ONLY static code audit — no code, database, or runtime changes  
**Method:** Inspection of React/TSX pages, shared components, `index.html`, and `index.css`  
**Runtime verification:** Not performed in this pass. Issues below are **code-verified** unless marked *needs runtime verification*.

---

## A. Overall Responsive Status

| Aspect | Status | Notes |
|--------|--------|-------|
| Architecture | Single responsive web app | One React SPA for all roles/devices; no separate mobile/desktop builds |
| Design approach | Mobile-first | Card lists, single-column layouts, touch-sized controls (`h-11`–`h-16`, `min-w-[44px]`) |
| Tailwind breakpoints | Default only (`sm`/`md`/`lg`) | **Zero `md:`/`lg:` usage in page components**; only a handful of `sm:` in dialogs/print preview |
| Viewport meta | Present | `width=device-width, initial-scale=1.0, maximum-scale=1` |
| Bottom navigation | Fixed on all authenticated routes | `BottomNav.tsx` — `fixed bottom-0 z-50` |
| Safe-area handling | Partial / inconsistent | `env(safe-area-inset-bottom)` used in `sales/new.tsx` and `workers.tsx`; `safe-area-bottom` class on nav is **not defined** in `index.css` |
| Desktop / laptop | Functional but not optimized | Same narrow (~full-width or `max-w-lg`) layout on 1280px+ screens; large empty margins |
| Tablet | Same as phone | No tablet-specific columns or side navigation |
| Phone portrait | Generally good | Most list/form screens usable; several fixed-footer conflicts |
| Phone landscape | Mostly OK | Long forms and modals may feel cramped; *needs runtime verification* |
| iOS Safari | Camera scan limited | `BarcodeDetector` API gate in `BarcodeCameraScanner.tsx` |
| Android Chrome | Best mobile target | Camera scan + USB scanner paths supported in code |

**Summary:** The app is intentionally built as a mobile shop-floor PWA. Core workflows are structurally sound on phones, but **fixed bottom bars conflict with bottom navigation on at least one critical screen**, owner navigation is overcrowded, and **desktop/tablet layouts are not adapted**. Inventory/report tables require horizontal scroll on small screens by design.

---

## B. Issues by Severity

### P0 — Unusable / Broken (code-verified)

| ID | Issue | Devices | Evidence |
|----|-------|---------|----------|
| P0-1 | **Purchase bill save footer hidden under bottom nav** | Phone portrait/landscape, tablet | `bills/purchase-new.tsx`: action bar `fixed bottom-0` (no z-index). `BottomNav.tsx`: `fixed bottom-0 z-50`. Save / Save & Print buttons sit beneath the nav layer. |

### P1 — Major Workflow Problem

| ID | Issue | Devices | Evidence |
|----|-------|---------|----------|
| P1-1 | **Owner bottom nav: 10 tabs in one row** | Phone portrait (primary) | `BottomNav.tsx` owner tabs = 10 items; `overflow-x-auto` on mobile with `text-[10px]` labels and `truncate`. Easy to miss tabs; requires horizontal scroll on narrow phones (~320–390px). |
| P1-2 | **Live camera barcode scan unavailable on iOS Safari** | iPhone, iPad Safari | `BarcodeCameraScanner.tsx` line 27–32: requires `BarcodeDetector`; shows `unsupported` state. Manual barcode field + USB scanner documented as fallback, but no iOS-native scan library. |
| P1-3 | **Sales detail header action overflow** | Phone portrait | `sales/detail.tsx` lines 124–160: single `flex` row with Back, title, status badge, Exchange, Void, Print — no `flex-wrap` or overflow handling. Likely clips or squeezes buttons on narrow screens. *Layout impact needs runtime verification.* |
| P1-4 | **Customer broadcast WhatsApp bar under bottom nav** | Phone | `customers/broadcast.tsx` line 458: `fixed bottom-6 z-40`. Bottom nav is `z-50`. Selected-customer action bar can be obscured. |
| P1-5 | **Inconsistent bottom padding vs fixed nav** | Phone | Pages use mixed bottom padding: `pb-10` (`my-purchases`), `pb-12` (`bills/new`), `pb-24` (`bills/index`, worker dashboard), `pb-28` (most pages), `pb-32` (long forms). Last content can sit under nav on lower-padding pages. |
| P1-6 | **Print flows rely on `window.open` popups** | Phone, tablet | `StickerPrintPreview.tsx` and `gst-invoice.ts` open new windows for print. Mobile Safari often blocks popups → user sees toast (`allowPopupsPrint`) but cannot print in-app. Major for invoice/sticker workflows on iPhone. |

### P2 — Noticeable Usability Issue

| ID | Issue | Devices | Evidence |
|----|-------|---------|----------|
| P2-1 | **Inventory report tables require horizontal scroll** | Phone, small tablet portrait | `InventoryReportsPanel.tsx`: `overflow-x-auto`, `whitespace-nowrap` on `<th>`/`<td>`. Functional but tedious for wide reports (8–12+ columns). |
| P2-2 | **Inventory report type tabs horizontal scroll** | Phone | Same file line 220: `overflow-x-auto` on 9 report-type chips. |
| P2-3 | **Sales export wizard month picker cramped** | Phone portrait | `reports.tsx` line 294: `grid grid-cols-4` for 12 month buttons (`h-9`, `text-xs`). ~80px per column on 320px screen — tight touch targets. |
| P2-4 | **Exchange new: fixed footer offset may be tight** | Phone | `exchanges/new.tsx` line 614: `fixed bottom-16`. Intentionally above nav, but combined with `pb-32` may still overlap on devices with large safe-area/home indicator. *Needs runtime verification on iPhone.* |
| P2-5 | **Sticker print preview scaled to 55%** | Phone | `StickerPrintPreview.tsx` line 218: `transform: scale(0.55)`. Preview text/QR very small on phone; readable mainly after zoom/scroll inside dialog. |
| P2-6 | **Bill PDF iframe fixed height** | Phone landscape, tablet | `bills/detail.tsx` line 303: `iframe` `h-[500px]`. May exceed short landscape viewport or feel small on tablet; no responsive height. |
| P2-7 | **`maximum-scale=1` disables pinch-zoom** | All mobile | `index.html` line 5. Hurts accessibility for low-vision users and zooming invoice previews. |
| P2-8 | **`safe-area-bottom` class undefined** | iPhone with home indicator | Referenced on `BottomNav.tsx` but absent from `index.css`. Nav may overlap iOS home indicator unless browser adds default padding. |
| P2-9 | **Hover-only visual affordances** | Touch devices | Widespread `hover:border-primary/40`, `hover:bg-*` without touch equivalents. Mitigated by `active:scale-95` on primary buttons, but secondary cards lack clear pressed state. |
| P2-10 | **Category/status filter chips horizontal scroll** | Phone | `products/index.tsx`, `purchases/index.tsx`, `bills/index.tsx`: `overflow-x-auto` filter rows — acceptable but easy to miss off-screen filters. |
| P2-11 | **New sale long form + keyboard** | Phone portrait | Many stacked inputs; sticky submit uses good offset (`sales/new.tsx` line 922) but middle fields may scroll under keyboard. *Needs runtime verification.* |
| P2-12 | **Manager dashboard team section density** | Phone | `dashboard.tsx` manager branch shows team attendance cards; structurally fine but long scroll with clock modal — *needs runtime verification*. |

### P3 — Minor Visual Issue

| ID | Issue | Devices | Evidence |
|----|-------|---------|----------|
| P3-1 | **No desktop/tablet layout adaptation** | Laptop, desktop, iPad landscape | No `md:`/`lg:` breakpoints in page TSX. Content stays single-column; wasted horizontal space on 1024px+ screens. |
| P3-2 | **Inconsistent content max-width** | Desktop | Some forms use `max-w-lg` / `max-w-3xl` (`exchanges/new`, `purchases/detail`); most pages full-bleed `px-5`. Visual inconsistency on wide screens. |
| P3-3 | **Bottom nav on desktop** | Laptop/desktop | Same bottom tab bar as phone; no sidebar or top nav for mouse users. Functional but non-standard for desktop ERP. |
| P3-4 | **Dialog default width on landscape phone** | Phone landscape | shadcn `DialogContent` defaults `max-w-lg`; tall dialogs (sticker preview, worker modals) may need internal scroll. |
| P3-5 | **10px nav labels** | All sizes | `BottomNav.tsx` line 86: `text-[10px]` — readable on high-DPI phones but small for older users. |
| P3-6 | **Sales stats cards 3-column grid** | Very narrow phone | `sales/detail.tsx` line 199: `grid-cols-3` with `text-sm` — may wrap awkwardly below ~300px. |

---

## C. Issues by Screen

### 1. Login (`login.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| — | **Acceptable** | All |
| P3 | Long shop name may wrap on very narrow phones | Phone portrait |

PIN pad uses `grid-cols-3`, `h-16` buttons (good touch targets). No bottom nav on login.

---

### 2. Owner Dashboard (`dashboard.tsx` — owner branch)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P1 | Indirect: 10-tab bottom nav | Phone |
| P3 | Single-column stats grid; no desktop multi-column | Laptop/desktop |
| — | `pb-28`, card layout, large CTA — acceptable | Phone, tablet |

---

### 3. Manager Dashboard (`dashboard.tsx` — manager branch)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P2 | Long page with team stats + clock sheet | Phone |
| P3 | Same mobile-only layout on desktop | Laptop |
| — | 9-tab nav (better than owner); card-based UI acceptable | Phone, tablet |

Worker clock bottom sheet (`max-w-xs` PIN grid) follows login pattern — good.

---

### 4. Worker Dashboard (`dashboard.tsx` — worker branch)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P1 | `pb-24` (less than standard `pb-28`) — bottom content closer to nav | Phone |
| — | Clock in/out, quick links — otherwise acceptable | All |

---

### 5. Customer Dashboard (`my-purchases.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P1 | `pb-10` — lowest padding in app; last purchase cards may sit under nav | Phone |
| — | 2-tab nav, simple card list — good for customer role | All |

---

### 6. New Sale / Billing (`sales/new.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P1 | Camera scan unsupported on iOS (via `BarcodeCameraScanner`) | iPhone/iPad Safari |
| P2 | Long form; keyboard may obscure mid-form fields | Phone portrait |
| — | **Good pattern:** sticky submit `bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-[60]` | Phone |
| — | USB/manual barcode path available | All |

---

### 7. Sales History (`sales/index.tsx`, `sales/detail.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P1 | Detail header action row overflow | Phone portrait |
| P1 | Invoice print via popup — blocked on mobile Safari | iPhone |
| P2 | 3-column amount summary tight on narrow screens | Phone |
| — | Index list cards with `truncate` — acceptable | Phone, tablet |

---

### 8. Products (`products/index.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P2 | Metal/category filter chips horizontal scroll | Phone |
| — | 2-column product grid, `pb-28` — acceptable | Phone, tablet |
| P3 | 2-col grid leaves unused space on desktop | Laptop |

---

### 9. Product Creation / Editing (`products/new.tsx`, `products/detail.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P2 | Long multi-section forms (scroll-heavy) | Phone |
| — | Full-width inputs `h-11`/`h-12`, image upload tap targets OK | Phone |
| P3 | No side-by-side fields on tablet/desktop | Tablet landscape, laptop |

Opening stock / stock adjustment sub-pages follow same pattern (`pb-28`).

---

### 10. Barcode Management (`barcodes.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| — | Sticky header, `flex-wrap` action buttons, QR on cards — acceptable | Phone, tablet |
| P2 | Product list can be long; selection + print flow scroll-heavy | Phone |

---

### 11. Barcode Print Preview (`StickerPrintPreview.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P1 | Print via `window.open` — unreliable on mobile | iPhone, Android browser |
| P2 | Preview scaled 0.55 — hard to read QR/text on phone | Phone |
| — | Dialog `max-w-[95vw] max-h-[92vh] overflow-y-auto` — good containment | All |

---

### 12. Purchases (`purchases/index.tsx`, `new.tsx`, `detail.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P2 | Status filter horizontal scroll on index | Phone |
| — | Card list index, `max-w-lg` detail — acceptable | Phone, tablet |
| P3 | `purchases/new.tsx` long form — same scroll pattern as sales | Phone |

---

### 13. Exchanges (`exchanges/index.tsx`, `new.tsx`, `detail.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P2 | New exchange fixed footer at `bottom-16` — tight vs nav + safe area | Phone |
| — | `max-w-3xl mx-auto` on new exchange — slightly wider, still single column | Tablet, laptop |
| — | Index/detail card layouts — acceptable | Phone |

---

### 14. Customers (`customers/index.tsx`, `new.tsx`, `detail.tsx`, `broadcast.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P1 | Broadcast WhatsApp bar (`z-40`) covered by nav (`z-50`) | Phone |
| — | Index/detail/new customer forms — standard card pattern, acceptable | Phone, tablet |

---

### 15. Bills / Invoices (`bills/index.tsx`, `new.tsx`, `detail.tsx`, `purchase-new.tsx`, `import.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| **P0** | **Purchase bill (`purchase-new.tsx`) save bar under nav** | Phone, tablet |
| P1 | `bills/new.tsx` only `pb-12` | Phone |
| P1 | `bills/index.tsx` `pb-24` | Phone |
| P2 | PDF iframe fixed 500px height | Phone landscape |
| — | Bill detail share modal uses bottom sheet pattern — OK | Phone |

---

### 16. Reports (`reports.tsx` — sales tab)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P2 | Export wizard month grid `grid-cols-4` cramped | Phone portrait |
| — | Metal stat cards single-column — readable | Phone, tablet |
| — | No chart canvas — numeric cards only (no chart responsiveness issue) | All |

---

### 17. Inventory Reports (`InventoryReportsPanel.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P2 | Wide data tables with horizontal scroll | Phone, tablet portrait |
| P2 | 9 report-type tabs scroll horizontally | Phone |
| — | Summary cards `grid-cols-2` — acceptable | Phone, tablet |

---

### 18. Workers / Staff (`workers.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| — | **Good pattern:** modal footers use `pb-[calc(5.5rem+env(safe-area-inset-bottom))]` | Phone |
| P2 | Add/edit worker modals tall; internal scroll required | Phone landscape |
| — | List cards on main page — acceptable | Phone, tablet |

---

### 19. Attendance (`attendance.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| — | **Acceptable** — card per worker, no wide tables, `pb-28` | All |

---

### 20. Profile (`profile.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| — | **Acceptable** — avatar, language grid `grid-cols-3`, PIN change, `pb-28` | All |

---

### 21. Settings
| Severity | Issue | Viewports |
|----------|-------|-----------|
| — | **No separate settings route** — language, PIN, avatar live on Profile. Same assessment as Profile. | All |

---

### 22. Navigation & Bottom Nav (`BottomNav.tsx`, `App.tsx`)
| Severity | Issue | Viewports |
|----------|-------|-----------|
| P1 | Owner 10-tab density + horizontal scroll | Phone |
| P2 | Undefined `safe-area-bottom` CSS class | iPhone |
| P3 | Bottom nav on desktop (no sidebar) | Laptop/desktop |
| — | `min-w-[44px]` touch targets, `active:scale-95` | Phone |
| — | Role-based tab sets (owner 10, manager 9, worker 6, customer 2) | All |

Tab counts: Owner 10 · Manager 9 · Worker 6 · Customer 2.

---

## D. Cross-Cutting / Multi-Screen Issues

| ID | Issue | Screens affected | Devices |
|----|-------|------------------|---------|
| X-1 | Fixed bottom action bars vs `BottomNav` z-index stack | Purchase bill, broadcast, exchanges new; pattern risk on future screens | Phone, tablet |
| X-2 | Inconsistent `pb-*` bottom spacing | bills/new, bills/index, my-purchases, worker dashboard vs standard pages | Phone |
| X-3 | No responsive breakpoints in pages | All 40+ page components | Tablet landscape, laptop, desktop |
| X-4 | `window.open` print pattern | Sales invoice, sticker print, bill print | Mobile Safari especially |
| X-5 | `BarcodeDetector` camera gate | New sale, any screen using `BarcodeCameraScanner` | iOS Safari |
| X-6 | Horizontal scroll for filters/tables | Products, purchases, bills, inventory reports | Phone portrait |
| X-7 | `maximum-scale=1` in viewport | Entire app | All mobile |
| X-8 | Partial safe-area support | BottomNav vs sales/new vs workers modals | iPhone |

---

## E. Recommended Fix Order

### Phase 1 — Unblock broken workflows (P0)
1. **Fix `bills/purchase-new.tsx` footer** — offset above nav (match `sales/new.tsx` sticky pattern) or raise z-index + `bottom` calc with safe-area.

### Phase 2 — High-impact mobile fixes (P1)
2. **Standardize bottom padding** — shared constant or layout wrapper: `pb-[calc(5.5rem+env(safe-area-inset-bottom))]` on all nav pages; fix `pb-10`/`pb-12`/`pb-24` outliers.
3. **Define global safe-area utilities** in `index.css` (`.safe-area-bottom`, page padding helper).
4. **Owner bottom nav redesign** — group secondary items (“More”), reduce to 5–6 visible tabs, or use scroll indicators; do not shrink below readable labels.
5. **Fix `customers/broadcast.tsx` FAB** — `bottom-[calc(4.5rem+env(safe-area-inset-bottom))]` and `z-[60]`.
6. **Sales detail header** — wrap actions to second row or overflow menu on narrow widths.
7. **Mobile print strategy** — in-page print preview / share sheet fallback when `window.open` fails (invoice + stickers).

### Phase 3 — Usability polish (P2)
8. **Inventory reports mobile view** — card rows or column picker instead of full wide table on `<md`.
9. **Reports export month picker** — `grid-cols-3 sm:grid-cols-4` or vertical list on narrow screens.
10. **Exchange new footer** — align offset with standardized nav clearance.
11. **Remove or relax `maximum-scale=1`** — allow zoom to 5× for accessibility.
12. **Sticker preview** — dynamic scale based on viewport or pinch-zoom container.
13. **Bill PDF preview** — `min-h-[50vh] max-h-[80vh]` responsive iframe.

### Phase 4 — Desktop/tablet enhancement (P3, optional)
14. **Introduce `md:`/`lg:` layouts** — centered `max-w-4xl` or two-column forms on ≥768px; optional sidebar nav on ≥1024px.
15. **Increase nav label size** where space allows (`text-xs` minimum).

---

## F. Screens Already Acceptable — Avoid Unnecessary Changes

These screens follow consistent mobile patterns and should **not** be redesigned unless fixing a cross-cutting issue above:

| Screen | Why acceptable |
|--------|----------------|
| **Login** | Large touch targets, centered layout, no nav overlap |
| **Attendance** | Card-based list, no wide tables, adequate padding |
| **Profile / Settings** | Clear sections, language grid, standard padding |
| **Customer dashboard (`my-purchases`)** | Simple 2-tab nav, card list — only fix bottom padding (P1-5), not layout |
| **Sales list (`sales/index`)** | Filter pills + card rows, truncation handled |
| **Products list** | 2-col grid works on phone/tablet; filters scroll but are usable |
| **Customers list/detail/new** | Standard patterns |
| **Barcodes page** | Good header, wrap buttons, QR cards |
| **Purchases list/detail** | Card UI, reasonable density |
| **Exchanges list/detail** | Card UI |
| **Worker dashboard** | Focused clock + quick actions — minor padding tweak only |
| **New Sale submit bar** | Reference implementation for sticky footer above nav |
| **Workers modals** | Reference implementation for safe-area modal footers |

**Do not change unnecessarily:** PIN pad UX, card-list index pages, dark mobile theme, single-app architecture, or business/API layers.

---

## Global CSS / Tailwind Notes

| Item | Finding |
|------|---------|
| Tailwind version | v4 via `@import "tailwindcss"` in `index.css` |
| Custom breakpoints | None defined; defaults: `sm` 640px, `md` 768px, `lg` 1024px |
| Page-level responsive classes | **0** `md:`/`lg:` in `src/pages/**/*.tsx` |
| `sm:` usage | Minimal — `StickerPrintPreview`, toast component, a few UI primitives |
| Global overflow | No `overflow-x-hidden` on `body`/`#root` — pages rely on per-component scroll |
| Typography | Inter font, readable base sizes on forms (`text-sm`–`text-lg`) |
| Touch feedback | `active:scale-95` common on primary actions |

---

## Device Matrix (Expected Experience)

| Device | Overall | Main gaps |
|--------|---------|-----------|
| Android phone | Good | Purchase bill footer (P0); crowded owner nav |
| iPhone | Fair | Camera scan (P1-2); print popups (P1-6); safe-area (P2-8) |
| Android tablet | Good | Same phone layout; horizontal space unused |
| iPad | Good/Fair | Safari camera/print limits; unused landscape width |
| Windows laptop | Functional | Bottom nav feels mobile-only; narrow content |
| MacBook | Functional | Same as Windows laptop |

---

## Concise Recommended Implementation Order

1. **Purchase bill footer overlap** (P0-1) — immediate  
2. **Bottom padding + safe-area utilities** (P1-5, P2-8, X-2) — app-wide layout helper  
3. **Owner bottom nav density** (P1-1) — navigation  
4. **Broadcast FAB + sales detail header** (P1-3, P1-4) — specific screens  
5. **Mobile print fallback** (P1-6) — invoice + stickers  
6. **iOS barcode fallback UX** (P1-2) — clearer prompt / alternative scan path  
7. **Inventory + reports mobile table UX** (P2-1, P2-3) — data-heavy screens  
8. **Viewport zoom + sticker/PDF preview polish** (P2-5, P2-6, P2-7)  
9. **Desktop/tablet layout pass** (P3-1) — only after mobile issues resolved  

---

*End of audit. No code or database modifications were made.*
