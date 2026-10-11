# Business identifier migration plan (review before DB changes)

**Status:** Proposal only — no migrations executed.

**Full spec (PUR-87282006 analysis, PUR-0001/GR0001 targets, concurrency, backfill, rollback):**  
[`business-reference-numbering-spec.md`](./business-reference-numbering-spec.md)

**Migration approval checklist (DDL/backfill/reconciliation — not executed):**  
[`migration-approval-checklist.md`](./migration-approval-checklist.md)

**Planning code:** `lib/jewellery-items/src/businessReferenceNumbering.ts`, `businessReferenceBackfill.ts`

**Read-only dry-run:** `npm exec --prefix scripts tsx -- scripts/business-reference-migration-dry-run.mjs` → `scripts/output/business-reference-migration-dry-run.json` (no DDL/DML). Clone setup: [`clone-verification-instructions.md`](./clone-verification-instructions.md).

**Approved prefix policy (planner code, not DB backfill):** GR rings (`vinti`), GC chains, GP generic gold pendants (category fallback), GT religious/deity pendants, GM Om, SP silver pendant key + silver category rules.

**Eligibility:** non-empty `barcode`, empty `display_code` — `isProductEligibleForDisplayCodeBackfill` / `partitionProductsForDisplayCodeBackfill`.

## Current state

| Entity | Stored business key | UI/export today (after this change) |
|--------|---------------------|-------------------------------------|
| Product | `products.barcode` (`MLJ` + zero-padded id) | Barcode shown as primary; system id footnote |
| Material lot | `purchases.bill_number` + `material_name` | `{bill} · {name}`; lot id secondary |
| Stock movement | `stock_movements.reference` (unique) | Reference string; fallback `{type}-{id}` |
| Sale | `MLJ-{saleId}` invoice pattern | Unchanged |
| Exchange | `exchange_number` (`MLJ-EX-xxxxx`) | Unchanged |
| Purchase | `purchases.bill_number` | Shown as purchase reference |

**Do not change:** QR/barcode payloads, WePrint 7-column CSV, BLE/dtpweb/A4 print paths, or existing `MLJ########` values.

## Optional future: category SKU column (e.g. GR0001, GC0001)

Display-only helper today: `{G|S}{category letter}{4-digit id}` when barcode is missing.

| Letter | Meaning |
|--------|---------|
| G / S | Gold / silver |
| R / C / P / N / E / B / … | Ring / chain / pendant / necklace / earring / bangle / … |

### Recommended schema (later)

1. Add nullable `products.display_code` (unique, optional) — **not** replacing `barcode`.
2. Add nullable `material_stock_lots.lot_code` (e.g. `LOT-PUR-87282006-0421`) — **not** replacing primary key.
3. Backfill from existing barcode / bill_number + id; no sequence reset.
4. Assign new codes via app logic on create (same transaction as barcode assignment).

### Migration order (when approved)

1. `pg_dump -Fc` backup.
2. Add columns + unique indexes (nullable).
3. Backfill script (read-only verify, then update in batches).
4. Deploy UI that prefers `display_code` → `barcode` → derived code.
5. Re-run inventory Excel export sample compare.

## Out of scope until review

- Renumbering product ids or barcodes
- Merging duplicate barcodes
- Changing `products.id` FK graph
