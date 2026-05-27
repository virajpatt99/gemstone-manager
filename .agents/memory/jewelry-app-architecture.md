---
name: Jewelry App Architecture
description: Stack, ports, auth method, artifact IDs, and key file locations for the Mavjibhai Laxmanbhai Jewellers app
---

## Stack
- pnpm monorepo (Node 24, TypeScript 5.9)
- API: artifacts/api-server — Express 5, Drizzle ORM, PostgreSQL, esbuild bundle, port 8080
- Frontend: artifacts/jewelry-shop — React + Vite, port 23178, previewPath "/"
- Auth: PIN-based sessions (express-session + connect-pg-simple), no Clerk
- Roles: owner | manager | worker | customer (all 4 in DB enum as of May 2026)

## Key files
- lib/db/src/schema/ — all Drizzle schemas (users, products, customers, sales, historical-bills, audit-logs)
- artifacts/api-server/src/middlewares/auth.ts — UserRole type + requireRole/requireAuth
- artifacts/api-server/src/routes/index.ts — route registration
- artifacts/api-server/src/routes/reports.ts — metal-stats, Excel export, audit logs
- artifacts/jewelry-shop/src/App.tsx — route definitions with ProtectedRoute
- artifacts/jewelry-shop/src/components/BottomNav.tsx — role-based nav tabs

## Navigation security
- owner: sees all tabs including Reports + Workers (team mgmt)
- manager: sees Home/Sales/Products/Customers/Bills/Reports/Profile (no Workers)
- worker: sees Home/Sales/Products/Customers/Bills/Profile only
- customer: sees My Purchases + Profile only

## Reports & export
- GET /api/reports/metal-stats — daily/monthly/yearly metal breakdown (owner+manager)
- GET /api/reports/export?year=&metalType= — Excel download (owner+manager)
- GET /api/reports/audit-logs — audit trail (owner only)
