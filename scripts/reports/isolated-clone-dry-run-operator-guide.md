# Isolated clone dry-run — operator guide

Use this **before** approving production Stage 2A DDL. Everything here is **read-only** on the clone. You are **not** migrating production yet.

**What you need:** A PostgreSQL database that is a **copy** of production data (branch, backup restore, or staging mirror)—**not** the live app database, and **not** the empty local `gemstone_bizref_verify` test database.

---

## Part 1 — Get an isolated snapshot (choose one path)

Do this only with **explicit approval** to copy production data. This repo does not create the snapshot for you.

### Option A — Supabase branch (if your plan supports it)

1. In the Supabase dashboard, open your project → **Branches**.
2. Create a branch from production (follow Supabase’s UI).
3. Open the branch’s **connection string** (use the **direct** or **session** Postgres URI for tools—not necessarily the pooler your app uses).
4. Keep that URI **private** (password manager or secure note). **Do not** commit it to git.

### Option B — Backup restore (local or other Postgres)

1. Take a provider backup or `pg_dump -Fc` of production (**approved one-time export**).
2. Create a **new empty** database on a separate server (e.g. local PostgreSQL or Docker).
3. Restore the dump into that database only (`pg_restore` or provider restore UI).
4. Build a Postgres connection URI for that **new** database only.

**Rule:** The clone must be on a **different** database name or host than production, so a mistake cannot point the dry-run at live traffic.

---

## Part 2 — Open a dedicated terminal session

Use a **new** PowerShell window (or terminal tab) used **only** for this dry-run.

1. Go to the repo root:

   ```powershell
   cd "C:\Users\ASUS\Downloads\Application Dev\Gemstone-Manager-newzip-Devyas\Gemstone-Manager-newzip"
   ```

2. Set the clone URL **for this session only** (paste your URI between the quotes):

   ```powershell
   $env:BUSINESS_REF_DRY_RUN_DATABASE_URL = "postgresql://USER:PASSWORD@HOST:5432/DATABASE"
   ```

   Alternate name (same meaning):

   ```powershell
   $env:DATABASE_CLONE_URL = "postgresql://..."
   ```

3. **Recommended safety:** In the same window, clear the app’s primary URL so nothing falls back to production:

   ```powershell
   Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
   ```

   The verification script **refuses** to use `DATABASE_URL` when isolated mode is on—but clearing it avoids mistakes in other commands.

**Never:** paste the URI into chat, tickets, screenshots, or git. **Never** commit `.env` with this value.

---

## Part 3 — Verify the target (before running the full dry-run)

### 3a. Metadata-only check (optional)

If you use `.env` for dev, `node scripts/probe-clone-capability.mjs` only prints **whether** keys exist and **hostnames**—not passwords. Prefer relying on the steps below if you want to avoid loading `.env`.

### 3b. Confirm host and database name

After setting `BUSINESS_REF_DRY_RUN_DATABASE_URL`, run the validator once—it prints **non-secret** session info:

```powershell
npm exec --prefix scripts tsx -- scripts/validate-business-ref-dry-run.mjs --require-isolated-clone
```

If the artifact file does not exist yet, this may fail on missing JSON—that is OK; look for connection errors vs. missing file.

**Better first connection check:** run the dry-run once (Part 4), then open the artifact’s `databaseTargetSummary`:

| Field | What you check |
|--------|----------------|
| `host` | Must **not** be your **production** pooler/host if you know it. Branch/localhost/docker is expected. |
| `database` | Must be the **clone** database name, not production’s default if they differ. |

**Stop here if:** you cannot tell whether this is production or clone. Fix the URI or create a proper snapshot first. **Do not** proceed to sign-off.

### 3c. Realistic row counts (quick SQL, optional)

Using `psql` or any SQL client connected **only to the clone**, run:

```sql
SELECT
  (SELECT COUNT(*) FROM products) AS products,
  (SELECT COUNT(*) FROM purchases) AS purchases,
  (SELECT COUNT(*) FROM material_stock_lots) AS material_lots;
```

Compare to what you expect from the live shop (same order of magnitude). Zeros or tiny counts on a “production clone” mean wrong database or empty restore.

**Stop here if:** counts are clearly wrong. Re-restore or fix the URI.

---

## Part 4 — Run isolated-clone verification (required)

From the **same** PowerShell session (clone URL still set):

```powershell
node scripts/run-isolated-clone-verification.mjs
```

This runs **both**:

1. `business-reference-migration-dry-run.mjs --require-isolated-clone` (read-only SELECTs)
2. `validate-business-ref-dry-run.mjs --require-isolated-clone` (recompute vs. artifact)

### Expected success indicators

**A. Wrapper exit code:** `0` (in PowerShell: `$LASTEXITCODE -eq 0`).

**B. Final JSON on screen** (example shape):

```json
{
  "ok": true,
  "connectionSource": "BUSINESS_REF_DRY_RUN_DATABASE_URL",
  "cloneUsed": true,
  "dryRunExit": 0,
  "validateExit": 0,
  "artifactPath": "scripts/output/business-reference-migration-dry-run.json"
}
```

| Field | Success |
|--------|---------|
| `ok` | `true` |
| `cloneUsed` | `true` |
| `connectionSource` | `BUSINESS_REF_DRY_RUN_DATABASE_URL` or `DATABASE_CLONE_URL` |
| `dryRunExit` / `validateExit` | `0` |

**C. Failure precheck (exit code 2):**

```json
{
  "ok": false,
  "step": "precheck",
  "message": "Set BUSINESS_REF_DRY_RUN_DATABASE_URL or DATABASE_CLONE_URL, then re-run. No DATABASE_URL fallback."
}
```

→ Set the clone URL in **this** session and try again.

### See full validator details (recommended)

The wrapper summarizes success; for the full validator JSON (including `liveSession` and `mismatches`):

```powershell
npm exec --prefix scripts tsx -- scripts/validate-business-ref-dry-run.mjs --require-isolated-clone
```

**Success:** `"ok": true` and `"mismatches": []`.

---

## Part 5 — Review the dry-run artifact

Open: `scripts/output/business-reference-migration-dry-run.json`

### Must look good for sign-off

| Field | Expect |
|--------|--------|
| `readOnly` | `true` |
| `databaseConnected` | `true` |
| `cloneUsed` | `true` |
| `totals.products` / `purchases` / `materialLots` | Match your clone sanity check (Part 3c) |

### Warnings to inspect (not always blockers)

| Field | Meaning | Action |
|--------|---------|--------|
| `duplicateDisplayCodes` | Two products would get the same proposed code | **Stop** — fix data or prefix policy before backfill |
| `prefixAmbiguities` | Missing/unknown item types, shared prefixes | Review with stakeholder; may accept with notes |
| `purchaseBillDuplicates` | Same `bill_number` on multiple purchases | Review; legacy data issue |
| `productsSkippedDisplayCodeBackfill` | No barcode or already has display code | Expected skips; read reasons |
| `prefixCollisionNotes` | Multiple item types share one prefix (by design) | Informational |
| `stockMovementReferencesPreserved` | Sample movement refs | Confirms planner does **not** rewrite movement refs |

**Note:** The dry-run does not read `display_code` from the DB yet. Use a **pre-backfill** snapshot (columns empty or absent) for accurate eligibility counts.

---

## Part 6 — Protect secrets

| Do | Don’t |
|----|--------|
| Set URI in **session** env (`$env:...`) | Commit URI to git or share in Slack/email |
| Close the terminal when finished | Leave URI in shell history on shared machines (clear history if needed) |
| Share **`databaseTargetSummary`** (host + db name) for reviews | Share full connection strings or passwords |
| Archive **`business-reference-migration-dry-run.json`** (no password inside) | Paste `.env` contents into tickets |

The scripts set `application_name` to `business-ref-dry-run-readonly` / `validate-biz-ref-dry-run` on connections—useful if your host logs app names.

---

## Part 7 — Stop safely (do not sign off)

**Stop and do not approve migration** if any of the following:

- `cloneUsed` is not `true` or you used production `DATABASE_URL` without a dedicated clone var.
- `databaseTargetSummary.host` / `database` might be production and you cannot prove otherwise.
- Row counts are zero or implausible for your shop.
- `duplicateDisplayCodes` is non-empty.
- Validator `ok` is `false` or `mismatches` is non-empty.
- Dry-run exits non-zero (connection error, missing table, permission denied).

**What to do:** Disconnect clients, discard the session env (`Remove-Item Env:BUSINESS_REF_DRY_RUN_DATABASE_URL`), fix the snapshot or URI, re-run from Part 3. **Do not** run Stage 2A DDL on production until this guide’s success criteria are met and stakeholders archive the JSON + validator output.

---

## Part 8 — After success (handoff, not migration)

1. Save `scripts/output/business-reference-migration-dry-run.json` and validator stdout (`ok: true`) for approval records.
2. Stakeholders review `proposedMappings` samples and warning arrays.
3. **Separate approval** is still required before production DDL (see `business-reference-stage-2a-runbook.md`).

---

## Quick reference — commands

```powershell
cd "C:\Users\ASUS\Downloads\Application Dev\Gemstone-Manager-newzip-Devyas\Gemstone-Manager-newzip"
$env:BUSINESS_REF_DRY_RUN_DATABASE_URL = "postgresql://..."   # session only
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
node scripts/run-isolated-clone-verification.mjs
npm exec --prefix scripts tsx -- scripts/validate-business-ref-dry-run.mjs --require-isolated-clone
```

**Related docs:** `scripts/reports/clone-verification-instructions.md`, `scripts/reports/business-reference-stage-2a-runbook.md`
