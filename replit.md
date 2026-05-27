# Suvarna — Jewelry Shop Manager

A mobile-first, visual-first shop management app for jewelry stores. Supports owner, worker, and customer roles. PIN-based login with no external auth dependencies.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000 → proxied at `/api`)
- `pnpm --filter @workspace/jewelry-shop run dev` — run the React frontend
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/scripts run seed` — seed database with demo data
- Required env: `DATABASE_URL`, `SESSION_SECRET`, `DEFAULT_OBJECT_STORAGE_BUCKET_ID`, `PRIVATE_OBJECT_DIR`, `PUBLIC_OBJECT_SEARCH_PATHS`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite, Tailwind CSS, Framer Motion, Wouter router, TanStack Query
- API: Express 5 + express-session (PIN/session-based auth, no Clerk)
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- Image storage: Replit Object Storage

## Where things live

- `lib/api-spec/openapi.yaml` — source of truth for the API contract
- `lib/api-client-react/src/generated/api.ts` — generated React Query hooks
- `lib/db/src/schema/` — DB schema (users, products, customers, sales)
- `artifacts/api-server/src/routes/` — Express route handlers
- `artifacts/jewelry-shop/src/pages/` — all frontend pages
- `artifacts/jewelry-shop/src/contexts/AuthContext.tsx` — session auth context

## Architecture decisions

- PIN-based session auth instead of Clerk (Clerk provisioning failed for this environment)
- Roles: owner (full access), worker (no team management), customer (own purchases only)
- All amounts in ₹ Indian locale via `Number(v).toLocaleString("en-IN")`
- Object storage for product images via presigned upload URLs
- Dark gold premium theme enforced in `:root` (no dark mode toggle needed)

## Product

- Owner/worker: dashboard with stats, sales tracking, pending payments, inventory alerts
- Product catalog: grid view by category, image upload, weight/purity tracking
- Sales: create sale with customer + product picker, advance/remaining payment tracking
- Payment history: per-sale payments tracked incrementally
- Customer profiles: purchase history per customer
- Team management (owner only): add/remove workers and owners

## User preferences

- Visual-first, mobile-first UI for low-literacy users
- Large touch targets, big icons, minimal text
- Indian currency format (₹) throughout
- No emojis in code unless explicitly requested

## Gotchas

- The API server uses esbuild for bundling (skips TS type checks at build time)
- `customFetch` in `lib/api-client-react/src/custom-fetch.ts` uses `credentials: "include"` for session cookie support
- DB schema changes require running `pnpm --filter @workspace/db run push`
- After OpenAPI spec changes, run codegen before typechecking

## Seed credentials

- **Owner**: mobile `9876543210` / PIN `1234`
- **Manager**: mobile `9876543213` / PIN `2580`
- **Worker**: mobile `9876543211` / PIN `5678`
- **Customer**: mobile `9876543212` / PIN `9999`

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
