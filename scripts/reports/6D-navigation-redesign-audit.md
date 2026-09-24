# 6D — Navigation & Routing Redesign Audit

**Project:** Gemstone Manager (`artifacts/jewelry-shop`)  
**Date:** 2026-09-24  
**Scope:** READ-ONLY audit — no code, database, route, or permission changes  
**Goal context:** Redesign to phone bottom nav (5 primary tabs + More) and desktop/tablet left sidebar, preserving all routes and role permissions.

---

## A. Current Navigation Structure

### Architecture overview

| Layer | File | Role |
|-------|------|------|
| Route definitions | `src/App.tsx` | Wouter `<Switch>` + `<Route>` — 40+ paths |
| Access control | `src/components/ProtectedRoute.tsx` | Redirects unauthenticated → `/login`; wrong role → `/` or `/my-purchases` |
| Bottom navigation | `src/components/BottomNav.tsx` | **Only** global nav component; rendered for all authenticated users |
| Auth state | `src/contexts/AuthContext.tsx` | `UserRole`: `owner` \| `manager` \| `worker` \| `customer` |
| Labels | `src/lib/i18n.ts` | Nav labels via `t(...)` |

There is **no top nav**, **no sidebar in use**, and **no `/settings` route**. Profile (`/profile`) serves as settings (language, PIN, avatar).

`BottomNav` is mounted in `AppRoutes` **outside** the route `<Switch>`, so it appears on every route except when `!user` (component returns `null`).

---

## B. Routes for Every Navigation Item

### Bottom-nav items (current)

| Label (i18n key) | EN label | Route | Icon (lucide) |
|------------------|----------|-------|---------------|
| `home` | Home | `/` | `Home` |
| `sales` | Sales | `/sales` | `ShoppingBag` |
| `exchanges` | Exchange | `/exchanges` | `Repeat` |
| `purchases` | Purchases | `/purchases` | `Truck` |
| `products` | Products | `/products` | `Package` |
| `customers` | Customers | `/customers` | `Users` |
| `bills` | Bills | `/bills` | `FileText` |
| `reports` | Reports | `/reports` | `BarChart2` |
| `workers` | Staff | `/workers` | `Settings` |
| `profile` | Profile | `/profile` | `UserCircle` |

**Customer-only nav** uses `purchases` label → route `/my-purchases` (not `/purchases`).

### All application routes (from `App.tsx`)

| Route | Page component | Allowed roles |
|-------|----------------|---------------|
| `/login` | `LoginPage` | Public |
| `/` | `DashboardPage` | owner, manager, worker |
| `/products` | `ProductsPage` | owner, manager, worker |
| `/products/new` | `NewProductPage` | owner, manager, worker |
| `/products/:id/opening-stock` | `ProductOpeningStockPage` | owner, manager |
| `/products/:id/stock-adjustment` | `ProductStockAdjustmentPage` | owner, manager |
| `/products/:id` | `ProductDetailPage` | owner, manager, worker |
| `/sales` | `SalesPage` | owner, manager, worker |
| `/sales/new` | `NewSalePage` | owner, manager, worker |
| `/sales/:id` | `SaleDetailPage` | owner, manager, worker |
| `/customers` | `CustomersPage` | owner, manager, worker |
| `/customers/new` | `NewCustomerPage` | owner, manager, worker |
| `/customers/broadcast` | `BroadcastPage` | owner, manager, worker |
| `/customers/:id` | `CustomerDetailPage` | owner, manager, worker |
| `/workers` | `WorkersPage` | **owner only** |
| `/attendance` | `AttendancePage` | owner, manager |
| `/my-purchases` | `MyPurchasesPage` | **customer only** |
| `/profile` | `ProfilePage` | owner, manager, worker, customer |
| `/bills` | `BillsPage` | owner, manager, worker |
| `/bills/new` | `NewBillPage` | owner, manager, worker |
| `/purchase-bills/new` | `NewPurchaseBillPage` | owner, manager, worker |
| `/bills/import` | `ImportBillsPage` | owner, manager, worker |
| `/bills/:id` | `BillDetailPage` | owner, manager, worker |
| `/purchases` | `PurchasesPage` | owner, manager, worker |
| `/purchases/new` | `NewPurchasePage` | owner, manager, worker |
| `/purchases/:id` | `PurchaseDetailPage` | owner, manager, worker |
| `/material-stock` | `MaterialStockPage` | owner, manager, worker |
| `/material-stock/opening` | `MaterialOpeningPage` | owner, manager |
| `/material-stock/:id/adjust` | `MaterialAdjustPage` | owner, manager |
| `/material-stock/refine` | `MaterialStockRefinePage` | owner, manager, worker |
| `/material-stock/create-product` | `MaterialStockCreateProductPage` | owner, manager, worker |
| `/material-stock/:id` | `MaterialStockDetailPage` | owner, manager, worker |
| `/barcodes` | `BarcodesPage` | owner, manager, worker |
| `/reports` | `ReportsPage` | owner, manager |
| `/exchanges` | `ExchangesPage` | owner, manager |
| `/exchanges/new` | `NewExchangePage` | owner, manager |
| `/exchanges/:id` | `ExchangeDetailPage` | owner, manager |
| *(fallback)* | `NotFound` | Any |

**Note:** There is no `/settings` route. Settings UX lives on `/profile`.

---

## C. Navigation by Role

### Owner (10 bottom tabs)

| # | Label | Route |
|---|-------|-------|
| 1 | Home | `/` |
| 2 | Sales | `/sales` |
| 3 | Exchanges | `/exchanges` |
| 4 | Purchases | `/purchases` |
| 5 | Products | `/products` |
| 6 | Customers | `/customers` |
| 7 | Bills | `/bills` |
| 8 | Reports | `/reports` |
| 9 | Staff | `/workers` |
| 10 | Profile | `/profile` |

### Manager (9 bottom tabs)

Same as owner **except no Staff** (`/workers`).

### Worker (6 bottom tabs)

| # | Label | Route |
|---|-------|-------|
| 1 | Home | `/` |
| 2 | Sales | `/sales` |
| 3 | Purchases | `/purchases` |
| 4 | Products | `/products` |
| 5 | Customers | `/customers` |
| 6 | Profile | `/profile` |

Worker has **no** nav entries for: Exchanges, Bills, Reports, Staff (matches route permissions).

### Customer (2 bottom tabs)

| # | Label | Route |
|---|-------|-------|
| 1 | Purchases | `/my-purchases` |
| 2 | Profile | `/profile` |

Customer login redirect: `/my-purchases` (`login.tsx`, `ProtectedRoute.tsx`).

---

## D. Current Bottom-Nav Implementation

**File:** `artifacts/jewelry-shop/src/components/BottomNav.tsx`

### Role selection logic

```tsx
const tabs =
  user.role === "owner" ? ownerTabs :
  user.role === "manager" ? managerTabs :
  user.role === "customer" ? customerTabs :
  workerTabs;
```

Default fallback for unknown roles → `workerTabs`.

### Active-route highlighting

```tsx
const isActive =
  location === tab.href ||
  (tab.href !== "/" && location.startsWith(tab.href));
```

| Behavior | Example |
|----------|---------|
| Exact match for home | `/` active only on `/` |
| Prefix match for other tabs | `/sales/new` → Sales tab active |
| **No match** | `/purchase-bills/new` → **no tab active** (path does not start with `/purchases` or `/bills` prefix consistently) |
| **No match** | `/attendance`, `/barcodes`, `/material-stock/*` → no tab active |

Visual active state: Framer Motion `layoutId="bottom-nav-indicator"` pill + primary icon/label color.

### Layout / CSS

| Property | Value |
|----------|-------|
| Position | `fixed bottom-0 left-0 right-0 z-50` |
| Safe area | Class `safe-area-bottom` — **not defined** in `index.css` |
| Mobile overflow | `overflow-x-auto` on tab row (owner scrolls horizontally) |
| Desktop (`sm+`) | `justify-around`, `overflow-x-visible` — same bottom bar, spread evenly |
| Touch targets | `min-w-[44px]`, icon 21px, label `text-[10px]` truncate |

### i18n keys used by bottom nav

| Key | EN value | Used for |
|-----|----------|----------|
| `home` | Home | Tab |
| `sales` | Sales | Tab |
| `exchanges` | Exchange | Tab |
| `purchases` | Purchases | Tab (+ customer tab label) |
| `products` | Products | Tab |
| `customers` | Customers | Tab |
| `bills` | Bills | Tab |
| `reports` | Reports | Tab |
| `workers` | Staff | Tab (nav-only consumer of this key) |
| `profile` | Profile | Tab |

Translations exist for **en**, **gu**, **hi** (`src/lib/i18n.ts`).

**Missing keys for proposed redesign:** `more`, `settings` (no i18n entry today).

---

## E. Existing Reusable Sidebar / Drawer Components

### 1. shadcn Sidebar (unused in app pages)

**File:** `src/components/ui/sidebar.tsx` (~727 lines)

| Feature | Detail |
|---------|--------|
| Provider | `SidebarProvider`, `useSidebar()` |
| Desktop | Fixed left sidebar — `hidden md:block` (≥768px) |
| Mobile | Collapses to **Sheet** overlay via `openMobile` |
| Building blocks | `Sidebar`, `SidebarContent`, `SidebarMenu`, `SidebarMenuButton`, `SidebarMenuItem`, `SidebarInset`, `SidebarTrigger`, `SidebarRail`, etc. |
| Mobile detection | `useIsMobile()` from `src/hooks/use-mobile.tsx` — **`max-width: 767px`** |
| Keyboard shortcut | `b` toggles sidebar |
| Cookie | Persists open/collapsed state (`sidebar_state`) |
| Theming | CSS vars: `--sidebar-width` (16rem), `--sidebar-width-mobile` (18rem) |

**Status:** Present in UI kit; **zero imports from pages or App.tsx**.

### 2. Sheet (used only by Sidebar internally)

**File:** `src/components/ui/sheet.tsx`  
Bottom/side slide-over panel. Suitable for **More menu** on phone.

### 3. Drawer (vaul — unused in pages)

**File:** `src/components/ui/drawer.tsx`  
Bottom drawer with overlay. Alternative for More menu.

### 4. No app-level layout shell

Pages render full-viewport content independently. No shared `AppLayout` wrapper today.

---

## F. Pages Affected by Bottom-Nav Spacing

Bottom nav is ~56–68px tall (code estimates **4.25rem**). Most pages add manual bottom padding.

### Standard padding (`pb-28` ≈ 7rem) — majority of pages

Dashboard (owner/manager), products, sales, customers, reports, attendance, workers, barcodes, exchanges, purchases, material-stock, profile, etc.

### Lower padding (risk of content under nav)

| File | Padding | Notes |
|------|---------|-------|
| `my-purchases.tsx` | `pb-10` | Customer dashboard |
| `bills/detail.tsx` | `pb-10` | |
| `bills/import.tsx` | `pb-10` | |
| `bills/new.tsx` | `pb-12` | |
| `bills/index.tsx` | `pb-24` | |
| `dashboard.tsx` (worker) | `pb-24` | |

### Extra padding for forms (`pb-32`)

`sales/new.tsx`, `exchanges/new.tsx`, `purchases/new.tsx`, `customers/broadcast.tsx`, material-stock create/detail/refine.

### Hard-coded nav offset (`4.25rem` + safe-area)

| File | Pattern | Purpose |
|------|---------|---------|
| `sales/new.tsx` | `sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-[60]` | Submit button above nav |
| `bills/purchase-new.tsx` | `fixed bottom-[calc(4.25rem+env(...))] z-[60]` | Save bar above nav |
| `workers.tsx` (modals) | `pb-[calc(5.5rem+env(...))]` | Modal footer above nav |

### Fixed elements competing with nav

| File | Pattern | z-index |
|------|---------|---------|
| `customers/broadcast.tsx` | `fixed bottom-6 z-40` | Below nav — overlap risk |
| `exchanges/new.tsx` | `fixed bottom-16` | May be tight vs nav |

### Desktop sidebar impact (future)

When a left sidebar is added, **every page** using full-width `px-5` will need either:
- A shared layout with `SidebarInset` + left margin, or
- Per-page `pl-*` adjustments.

No pages currently account for left sidebar width.

---

## G. Recommended Responsive Navigation Structure

### Phone (<768px) — primary bottom tabs

**Owner & Manager:**

| Tab | Route | Icon suggestion |
|-----|-------|-----------------|
| Home | `/` | Home |
| Sales | `/sales` | ShoppingBag |
| Products | `/products` | Package |
| Customers | `/customers` | Users |
| More | *(opens menu)* | Menu / MoreHorizontal |

**More menu contents (role-filtered):**

| Item | Route | Owner | Manager | Worker |
|------|-------|:-----:|:-------:|:------:|
| Purchases | `/purchases` | ✓ | ✓ | ✓ |
| Exchanges | `/exchanges` | ✓ | ✓ | — |
| Bills | `/bills` | ✓ | ✓ | — |
| Reports | `/reports` | ✓ | ✓ | — |
| Staff | `/workers` | ✓ | — | — |
| Profile | `/profile` | ✓ | ✓ | ✓ |
| Settings | `/profile` | ✓ | ✓ | ✓ |

**Settings note:** No separate route exists. Options: (a) link to `/profile` with a second label, (b) add `/profile#settings` anchor, or (c) add `/settings` route later that renders profile sections — **route addition is out of scope unless explicitly approved**; safest is `/profile` with i18n label `settings` pointing to same page.

**Worker phone:** Same 5-tab bar; More contains only **Purchases** + **Profile** (items worker can access).

**Customer phone:** Keep minimal nav (2 tabs) or map **Home → `/my-purchases`**, **Profile → `/profile`**. Proposed 5-tab + More model does not apply cleanly to customer role.

### Tablet / laptop / desktop (≥768px) — left sidebar

Use existing `SidebarProvider` + `Sidebar` + `SidebarInset`:

| Sidebar item | Route | Owner | Manager | Worker | Customer |
|--------------|-------|:-----:|:-------:|:------:|:--------:|
| Home | `/` or `/my-purchases` | ✓ | ✓ | ✓ | ✓ |
| Sales | `/sales` | ✓ | ✓ | ✓ | — |
| Products | `/products` | ✓ | ✓ | ✓ | — |
| Customers | `/customers` | ✓ | ✓ | ✓ | — |
| Purchases | `/purchases` | ✓ | ✓ | ✓ | — |
| Exchanges | `/exchanges` | ✓ | ✓ | — | — |
| Bills | `/bills` | ✓ | ✓ | — | — |
| Reports | `/reports` | ✓ | ✓ | — | — |
| Staff | `/workers` | ✓ | — | — | — |
| Profile | `/profile` | ✓ | ✓ | ✓ | ✓ |

**Hide bottom nav on `md+`**; show sidebar only.

### Secondary pages (never in primary nav)

Remain reachable via in-app links only:

| Area | Routes | Current entry points |
|------|--------|---------------------|
| Attendance | `/attendance` | Owner/manager dashboard |
| Barcodes | `/barcodes` | Owner dashboard |
| Material stock | `/material-stock/*` | Purchases page header |
| Customer broadcast | `/customers/broadcast` | Customers page |
| Bill subflows | `/bills/new`, `/bills/import`, `/purchase-bills/new` | Bills / purchases UI |
| Create/detail paths | `/*/new`, `/*/:id`, etc. | Parent list pages |

Consider adding **Attendance**, **Barcodes**, and **Material stock** to owner/manager sidebar (or More menu) during redesign — they are frequently used but currently absent from nav.

---

## H. Exact Files That Would Need Modification

### Core navigation (required)

| File | Change |
|------|--------|
| `src/components/BottomNav.tsx` | Reduce to 5 primary tabs; add More trigger; hide on `md+` |
| `src/App.tsx` | Wrap routes in `SidebarProvider` + layout shell; conditionally render sidebar vs bottom nav |
| **New:** `src/components/AppSidebar.tsx` (or `NavSidebar.tsx`) | Role-based sidebar menu using shadcn Sidebar primitives |
| **New:** `src/components/NavMoreMenu.tsx` | Sheet/Drawer with secondary links; role-filtered |
| **New:** `src/components/AppLayout.tsx` | Shared shell: sidebar + main inset + bottom nav slot |
| `src/lib/i18n.ts` | Add `navMore`, `settings` keys (en/gu/hi) |

### Layout / spacing (highly recommended)

| File | Change |
|------|--------|
| `src/index.css` | Define `.safe-area-bottom`, shared `--nav-height` / `--bottom-nav-height` CSS variables |
| **New:** `src/lib/layoutConstants.ts` | Single source for `4.25rem` nav offset used in fixed footers |
| All pages with `pb-24`/`pb-28`/`pb-32` | Migrate to layout wrapper padding OR CSS variable — **30+ page files** |
| `src/pages/sales/new.tsx` | Update sticky offset to use shared constant |
| `src/pages/bills/purchase-new.tsx` | Update fixed footer offset |
| `src/pages/workers.tsx` | Update modal footer padding |
| `src/pages/exchanges/new.tsx` | Align fixed footer with nav height |
| `src/pages/customers/broadcast.tsx` | Fix FAB offset above nav |

### Optional / supporting

| File | Change |
|------|--------|
| `src/hooks/use-mobile.tsx` | Already 768px — align with Tailwind `md:` if sidebar uses `md:block` |
| `src/components/ui/sidebar.tsx` | May need app branding tweaks only; likely reusable as-is |
| `src/pages/dashboard.tsx` | May add sidebar links for attendance/barcodes (optional) |

### Files that should NOT change (per requirements)

- `src/components/ProtectedRoute.tsx` — keep role checks
- `artifacts/api-server/**` — no API/role changes
- Database / auth backends

---

## I. Risks and Compatibility Considerations

### 1. Role permissions vs nav visibility

Nav must **filter by role** to match `ProtectedRoute` — not expand access. Worker must not see Exchanges/Bills/Reports/Staff links. `ProtectedRoute` already blocks direct URL access.

### 2. Active-state logic for More

More tab should appear active when current path matches **any** secondary route (e.g. `/reports`, `/workers`). Requires shared `isNavActive(href, location)` helper with explicit path lists.

### 3. Path prefix edge cases

| Path | Issue |
|------|-------|
| `/purchase-bills/new` | Does not match `/purchases` or `/bills` prefix — Bills or Purchases should highlight via explicit rules |
| `/my-purchases` vs `/purchases` | Different routes, same label key — customer vs staff |

### 4. Framer Motion `layoutId`

Single `layoutId="bottom-nav-indicator"` across tabs may animate oddly when switching to/from More menu. May need separate indicator logic.

### 5. Bottom nav height change

Reducing from 10 → 5 tabs changes height slightly but **`4.25rem` hard-coded offsets** across multiple files assume current nav height. Centralize before/after redesign.

### 6. Safe area

`safe-area-bottom` class on nav is undefined. iOS home indicator may overlap nav or fixed footers until CSS utilities are added.

### 7. Customer role

Proposed phone model targets shop staff. Customer app (2 tabs) needs a **separate nav config** — do not force 5-tab + More on customers.

### 8. Settings vs Profile duplication

Linking both to `/profile` is valid but may confuse users; consider one menu entry or section headers inside More.

### 9. Desktop sidebar + existing fixed footers

On desktop, bottom nav hidden → fixed footers using `4.25rem` offset may leave unnecessary gap unless offsets are **responsive** (bottom offset 0 on `md+` when no bottom nav).

### 10. No E2E nav tests observed

Navigation refactor should add smoke tests for role-based menu contents and active highlighting.

### 11. shadcn Sidebar cookie / SSR

Sidebar persists state in document cookie — fine for SPA; ensure no flash on load.

---

## J. Recommended Implementation Order

1. **Define nav config module** (`src/lib/navConfig.ts`) — single array of `{ href, labelKey, icon, roles[] }` consumed by bottom nav, More menu, and sidebar. No UI change yet.

2. **Add i18n keys** — `navMore`, `settings` (and optionally `navAttendance`, `navBarcodes`, `navMaterialStock` if promoting secondary pages).

3. **Add CSS layout variables** — `--bottom-nav-height`, `.safe-area-bottom`, shared padding utility class (e.g. `.page-with-bottom-nav`).

4. **Create `AppLayout` shell** — `SidebarProvider`, conditional sidebar (md+) + bottom nav (<md) + `SidebarInset` for children.

5. **Implement `AppSidebar`** — full role-filtered menu for ≥768px; wire active states.

6. **Refactor `BottomNav`** — 5 primary tabs + More button; hide when `md+`; consume nav config.

7. **Implement `NavMoreMenu`** — Sheet with secondary links; role-filtered; active highlighting.

8. **Migrate page padding** — replace scattered `pb-28` with layout wrapper; update fixed-footer pages to use layout constants with responsive offsets.

9. **Fix known overlap pages** — broadcast FAB, exchanges/new footer (from 6C audit).

10. **Customer nav** — keep dedicated 2-tab config; exclude from staff More menu logic.

11. **Verify all roles** — manual + automated: owner (10 routes), manager (9), worker (6), customer (2).

12. **Optional enhancements** — add Attendance/Barcodes/Material stock to sidebar for owner/manager; Settings anchor on profile.

---

## Appendix: Links NOT in Bottom Navigation

Routes/pages reachable only via dashboard, list actions, or deep links:

| Route | Roles | How users reach it today |
|-------|-------|--------------------------|
| `/attendance` | owner, manager | Dashboard cards (owner + manager) |
| `/barcodes` | owner, manager, worker | Owner dashboard |
| `/material-stock` | owner, manager, worker | Purchases page icon button |
| `/material-stock/*` | varies | Material stock subflows |
| `/customers/broadcast` | owner, manager, worker | Customers page button |
| `/sales/new` | owner, manager, worker | Dashboard CTA, sales list |
| `/products/new` | owner, manager, worker | Products list |
| `/purchases/new` | owner, manager, worker | Purchases list |
| `/exchanges/new` | owner, manager | Exchanges list |
| `/bills/new` | owner, manager, worker | Bills page |
| `/bills/import` | owner, manager, worker | Bills page |
| `/purchase-bills/new` | owner, manager, worker | Bills / purchase flows |
| All `/:id` detail routes | varies | List item taps |
| `/login` | public | Logout |

---

*End of audit. No code, database, routes, or permissions were modified.*
