---
name: Mavjibhai Laxmanbhai Jewellers App
description: Key architectural decisions and constraints for the jewelry management app
---

## Stack
- pnpm monorepo, React+Vite (artifacts/jewelry-shop, served via $PORT), Express 5 backend (artifacts/api-server), PostgreSQL+Drizzle ORM
- Session-based PIN auth: bcrypt-hashed PINs stored in users table

## Login credentials (dev)
- Owner: 9876543210 / 1234
- Manager: 9876543213 / 1111
- Worker: 9876543211 / 5678

## Critical constraints
- **NEVER run db:push** — it drops manually-added columns (gross_weight, barcode, etc.) and the session table. Use raw SQL only for schema changes.
- Attendance table created manually via raw SQL: `CREATE TABLE IF NOT EXISTS attendance (id SERIAL PK, user_id INT, worker_name TEXT, date TEXT, clock_in TEXT, clock_out TEXT, UNIQUE(user_id, date))`
- Static uploads served at `/api/uploads` from `uploads/` directory (app.ts line 61)

**Why:** Drizzle schema doesn't reflect all manually-added columns, so db:push would revert them.

## Role-based restrictions
- LogoutButton component: only appears in workers.tsx (profile page). Removed from all other pages.
- PIN reset in workers.tsx: restricted to `currentUser?.role === "owner"` only
- Product delete: already gated on `user?.role === "owner"` in products/detail.tsx
- Workers/managers can ADD products but cannot edit or delete them

## Billing calculation
- Metal value = net weight × rate
- Making charge % applies on GROSS weight × rate (not net weight)
- Stone/wastage weight = gross - net (shown informatively, not charged)
- "Pay Full Amount" button fills advancePaid with total amount

## Purity validation (products/new.tsx)
- Gold purities: 24K, 22K, 20K, 18K, 14K, 10K
- Silver purity: Silver 925
- Mismatch between metalType and purity shows inline warning and blocks save
