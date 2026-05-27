---
name: DB Enum and Raw Column Gotcha
description: How to safely handle raw ALTER TABLE columns and enum changes alongside Drizzle push
---

## The problem
The sales, products tables have many columns added via raw ALTER TABLE SQL (not originally in Drizzle schema). Running `db:push` without first adding those columns to the schema causes Drizzle to offer to DELETE them.

## Rule
Before running `db:push`, always add any raw-SQL-added columns to the matching Drizzle schema file. For this project:
- sales: paymentMethod, metalRate, metalValue, makingChargeAmount, makingChargeType, makingChargeValue, gstAmount, soldBy, billPhotoUrl
- products: metalType, barcode, grossWeight, makingCharge, makingChargeType, status

## Enum changes
PostgreSQL enum changes (ADD VALUE) must be done via raw SQL first:
`ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'manager';`
Then update the Drizzle schema to match. The push will be a no-op for the enum since it already matches.

## Session table
The `session` table is managed by connect-pg-simple and is NOT in the Drizzle schema. Drizzle will always offer to delete it — always reject that change.

**Why:** esbuild ignores TypeScript type errors so the API builds fine, but the DB constraint will reject inserts with unknown enum values at runtime.
