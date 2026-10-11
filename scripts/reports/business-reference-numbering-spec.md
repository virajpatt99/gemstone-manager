# Business reference numbering — inspection & migration spec

**Status: REVIEW ONLY — no schema/data migration executed.**

Companion code (planning helpers, no DB writes): `lib/jewellery-items/src/businessReferenceNumbering.ts`, `businessReferences.ts`.

---

## Phase 1 — Inspection findings

### Why `PUR-87282006` exists

Operational purchases auto-generate `bill_number` when the user leaves it blank:

```231:231:artifacts/api-server/src/routes/purchases.ts
    const autoBill = billNumber?.trim() || `PUR-${Date.now().toString().slice(-8)}`;
```

- **Format:** `PUR-` + last **8 digits** of `Date.now()` (milliseconds at submit time).
- **Intent:** Quick unique-ish supplier bill reference without a counter; **not** sequential `PUR-0001`.
- **Example:** Purchase id **442** in the live audit DB has `PUR-87282006` — consistent with a timestamp suffix, not `PUR-0442`.

### Uniqueness today (purchases)

| Mechanism | Guaranteed? |
|-----------|-------------|
| Primary key `purchases.id` | Yes |
| `bill_number` | **No** — `text NOT NULL` only; **no UNIQUE index** in Drizzle schema |
| Timestamp suffix | Usually unique; **collision possible** if two POSTs share the same millisecond |
| Manual entry | Staff can duplicate supplier invoice numbers |

**Implication:** Material lot movements and stock movements store `reference: autoBill` — they inherit the same string; search by purchase bill still works via `purchases.bill_number`.

### Product identifiers (unchanged by this spec)

| Field | Generation | Uniqueness |
|-------|------------|------------|
| `products.id` | `serial` PK | Yes |
| `products.barcode` | `MLJ` + zero-padded id on create/assign (`defaultBarcodeForId`) | Partial unique index when non-empty |
| QR / camera scan | Payload = **barcode** (`MLJ…`); `normalizeScannedProductCode` | Not display codes |

### Stock / material references (already structured)

| Type | Generator | Example |
|------|-----------|---------|
| Opening stock | `opening_stock_ref_seq` | `OS-000042` |
| Stock adjustment | `stock_adjustment_ref_seq` | `ADJ-000012` |
| Material opening | `material_opening_ref_seq` | `MOS-000003` |
| Material adjustment | `material_adjustment_ref_seq` | `MAD-000001` |
| Refinement | `refinement_number_seq` | `REF-00005` |
| Sale (movement) | `SALE-{saleId}` | `SALE-000928` |
| Exchange | sequence | `MLJ-EX-00001` |
| Purchase (movement) | **purchase `bill_number`** | `PUR-87282006` |

`opening_stock_records.reference`, `stock_adjustments.reference`, etc. have **UNIQUE** constraints.

### Excel exports (current, non-migrating)

`inventoryExportFormat.ts` adds **Sr. No.**, human headers, **Product Code / Barcode**, **System ID**, business refs. WePrint CSV **unchanged** (7 columns; Barcode/QRCode still from `productBarcodeValue`).

---

## Phase 2 — Target formats (proposed)

### Four digits = minimum width, not maximum

All formatters use `formatSequenceNumber(n, minWidth)` → `String(n).padStart(minWidth, "0")`. Values **≥ 10 000 keep full length** (no wrap at 9999, no truncation).

| Entity | Examples |
|--------|----------|
| Product | `GR0001`, `GR9999`, `GR10000`, `GR12345`, `GR100000` |
| Purchase | `PUR-0001`, `PUR-9999`, `PUR-10000`, `PUR-12345` |
| Material lot | `LOT-PUR-12345-001` (purchase segment grows with purchase number) |

**Tests:** `node scripts/test-business-reference-numbering.mjs` (boundary cases above).

**DDL note:** PostgreSQL `text` / `integer` counters support arbitrary length; proposed UI caps in `PROPOSED_REFERENCE_MAX_LENGTH` are documentation only until migration DDL is written.

### Products — shop display code (`display_code` column, future)

| Pattern | Example | Scope |
|---------|---------|--------|
| `{metal}{category}####` | `GR0001`, `GC0002` | Gold ring, gold chain |
| Silver | `SR0001`, `SK0001` | Silver ring, silver payal (anklet → `SK`) |

- **Prefix resolution:** `ITEM_TYPE_DISPLAY_PREFIX` (e.g. `vinti`→`GR`, `chain`→`GC`) else `metalPrefixLetter` + `CATEGORY_DISPLAY_SUFFIX` (see `businessReferenceNumbering.ts`).
- **Sequence:** **Per prefix namespace** (GR0001, GR0002 independent of GC0001).
- **Does not replace** `barcode` / QR / WePrint Barcode+QRCode columns.

### Purchases

| Pattern | Example |
|---------|---------|
| `PUR-####` | `PUR-0001`, `PUR-0002` |

- New column suggested: `purchase_number` (UNIQUE) — sequential.
- **Keep** existing `bill_number` as **supplier invoice / legacy alias** (includes all `PUR-{8 digit}` values).

### Material lots

| Pattern | Example |
|---------|---------|
| `LOT-{purchase_number}-{seq}` | `LOT-PUR-0001-001` |

- `seq` = 1-based index of lots created under that purchase (or global lot sequence — pick one in migration; per-purchase recommended).

### Stock movements

- **Keep** existing `reference` strings for historical rows.
- **New** product qty movements: continue entity-linked refs; optional standard `SM-{seq}` only if a gap is found — **low priority** because OS-/ADJ-/SALE-/purchase bill refs already exist.

---

## Phase 3 — Consumer map (FKs stay on `id`)

### Must keep working unchanged

| Consumer | Uses | Notes |
|----------|------|-------|
| All FKs | `products.id`, `purchases.id`, `material_stock_lots.id`, … | No PK renumber |
| `GET /api/products/barcode/:code` | `products.barcode` | GR codes **must not** replace scan target unless explicitly extended |
| `scannedProductCode.ts` | MLJ + legacy patterns | No GR in scanner until product policy says so |
| WePrint CSV | ItemCode derived separately; Barcode/QR = MLJ | Do not repoint QR to `display_code` |
| Label print / BLE / dtpweb / A4 GST | Barcode + product id internally | Unchanged |
| Invoices | Sale id → `MLJ-######` | Unchanged |
| `inventoryReports.ts` | Joins on ids; shows barcode, bill_number, reference | Add columns in export only |
| Purchases UI / material trace | `bill_number` search (`ilike`) | **Retain aliases** for old PUR-87282006 |

### New display layer (post-migration)

| Surface | Show |
|---------|------|
| Product detail / lists | `display_code` + barcode footnote |
| Purchase detail | `purchase_number` + supplier `bill_number` |
| Material lot | `lot_code` + legacy bill string in search index |
| Reports Excel | Sr. No., business refs, System ID |

---

## Backfill rules (deterministic)

### 1. `purchase_number` (`PUR-####`)

1. `ORDER BY id ASC`.
2. Assign `PUR-0001`, `PUR-0002`, … by row number.
3. **Do not** overwrite `bill_number`.
4. Insert optional `purchase_reference_aliases(bill_number)` or rely on `bill_number` column for search.

**Live sample (audit DB):**

| id | bill_number (kept) | proposed purchase_number |
|----|--------------------|---------------------------|
| 442 | PUR-87282006 | PUR-0001 |

### 2. `products.display_code`

For each prefix namespace (e.g. `GR`):

1. Select products with **non-empty** `barcode` and **empty** `display_code` (planner: `isProductEligibleForDisplayCodeBackfill`), ordered by `id ASC` within each prefix.
2. Resolve prefix via `item_type_key` + `metal_type` (+ `getJewelleryItemType` at backfill time).
3. Assign `GR0001`, `GR0002`, … **within that prefix only**.
4. **Never** modify `barcode`.

**Live samples (ids 1585–1594, barcodes MLJ…):**

| id | barcode (unchanged) | item (from audit) | proposed display_code* |
|----|---------------------|-------------------|-------------------------|
| 1585 | MLJ00001585 | Finger Ring | GR0001 (if only gold ring in namespace) |
| 1586–1588 | MLJ… | Pendant | GP0001–GP0003 |
| 1589–1594 | MLJ… | Religious Pendant | GP0004–GP0009 |

\*Exact numbers depend on full-table ordering within each prefix; run dry-run SQL before apply.

### 3. `material_stock_lots.lot_code`

For lot **421** (Dhechka, purchase 442):

- `purchase_number` = `PUR-0001`
- First lot on purchase → **`LOT-PUR-0001-001`**
- Keep `material_name`, FK `purchase_id`.

### 4. Stock movements

- **No backfill** of `reference` column.
- UI/export already prefers `reference`; purchase movements keep `PUR-87282006` string.

---

## Uniqueness & concurrency strategy (implementation design)

### Counter table (recommended)

```sql
-- PROPOSED — not applied
CREATE TABLE business_ref_counters (
  namespace text PRIMARY KEY,  -- e.g. 'GR', 'GC', 'PUR'
  last_value integer NOT NULL DEFAULT 0
);
```

**Allocation (single transaction):**

```sql
UPDATE business_ref_counters SET last_value = last_value + 1
  WHERE namespace = $1
  RETURNING last_value;
-- FOR UPDATE on row; insert namespace on first use
```

- Serializable or `SELECT … FOR UPDATE` prevents duplicate GR0001 under concurrent creates.
- **Alternative:** one PostgreSQL `SEQUENCE` per prefix — workable but many sequences; counter table is easier to audit.

### Collision checks

- `display_code` UNIQUE (nullable).
- `purchase_number` UNIQUE.
- `lot_code` UNIQUE.
- Prefix collision audit: run script listing two item types mapping to same prefix (override table in code).

### Historical / import

- Imported products: assign next sequence in prefix; barcode from import file preserved.
- Imported purchases: `purchase_number` new; `bill_number` = supplier doc number.

---

## Existing purchase references & search

| Need | Approach |
|------|----------|
| Find purchase by old `PUR-87282006` | Continue `ilike` on `bill_number` |
| Show in UI | Label: “Supplier bill / legacy ref” |
| Show new number | “Purchase no. PUR-0001” |
| Material lot subtitle | Both in search metadata JSON optional |

---

## Migration steps (when approved)

1. **Backup:** `pg_dump -Fc`.
2. **DDL:** Add nullable `products.display_code`, `purchases.purchase_number`, `material_stock_lots.lot_code`, `business_ref_counters`; UNIQUE indexes (partial/nullable safe).
3. **Dry-run script (read-only):** `node scripts/business-reference-migration-dry-run.mjs` → `scripts/output/business-reference-migration-dry-run.json`. Prefer `BUSINESS_REF_DRY_RUN_DATABASE_URL` or `DATABASE_CLONE_URL` over live `DATABASE_URL`.
4. **Backfill transaction batches** (products by prefix, purchases by id, lots by purchase).
5. **Deploy API:** On create product → allocate `display_code`; on create purchase → `nextPurchaseNumber()` instead of `Date.now()` suffix.
6. **Deploy UI:** Prefer new columns; keep fallbacks.
7. **Verify:** i18n, exports, scan MLJ sample, WePrint row, concurrent create stress test (2 workers).

### Rollback

1. Revert app to previous release (ignores new columns).
2. Columns nullable — no FK breakage.
3. Optional: drop columns only after backup; **never** rollback barcodes or PKs.

---

## Affected screens (post-migration UI)

| Screen | Change |
|--------|--------|
| Products list/detail | Show `display_code`; barcode for labels |
| Purchases list/detail | `PUR-0001` header; legacy bill secondary |
| Material stock | `LOT-PUR-0001-001` |
| Reports / Excel | Already Sr. No. + codes; wire to DB columns |
| Barcodes / sales scan | **Still MLJ only** |
| WePrint export | **No column change** |

---

## Stop gate

**Do not run DDL/DML** until stakeholders sign off on:

1. Prefix map for all top item types (extend `ITEM_TYPE_DISPLAY_PREFIX`).
2. Sample backfill output on production clone.
3. Policy: whether `display_code` ever printed on tags (default: **no**, barcode only).
