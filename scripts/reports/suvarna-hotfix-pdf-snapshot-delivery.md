# Delivery: PDF Chromium + immutable sold snapshots + audit + sale #938

## Production vs local (why they differ)

| | Production | Local |
|---|------------|-------|
| URL / runtime | https://mavji-laxman-jewellers.onrender.com | Windows + system Chrome |
| Deployed commit | `43d8d84` (PR #6 merge) | `705df0c` + **uncommitted** hotfix (until this release) |
| Chromium install path | `.chrome/` via `install-render-chromium.mjs` at `43d8d84` | N/A (uses `C:\Program Files\...\chrome.exe`) |
| `PUPPETEER_CACHE_DIR` (blueprint at prod) | `/opt/render/project/src/.chrome` | unused |
| Sold-product catalogue snapshots | Not in deployed source | In working tree (steps 189–192 + create/read paths) |

**Primary gap:** production is still running **older source**. Local “works” for PDF because system Chrome exists; production fails with `CHROME_MISSING` because the deployed installer targets `.chrome`, which does not reliably remain available at Render runtime, and there is no stable marker/shim.

Health probe (read-only): `GET /api/healthz` → `{"status":"ok","database":"postgres"}` — app is up; PDF path is separate.

## Root causes addressed in this hotfix

1. **Chromium:** non-hidden `render-chromium/`, marker `executable-path.txt`, stable `render-chromium/chrome` symlink/copy, start-script recovery when dashboard `CHROME_PATH` points at a missing old path, PDF resolver prefers marker/stable path.
2. **Sold snapshots:** persist `product_name` / `category` / `item_type_key` / `origin_type` at sale create; prefer snapshots on read; startup schema 189–192.
3. **Sale #938:** investigation only — intended status after void is `fulfilment_review`; no prod data mutation.

## Deploy steps (after merge)

1. Merge this PR to the branch Render auto-deploys (`main`).
2. Leave dashboard **`CHROME_PATH` unset** (or clear a stale `.chrome/...` value). Optional: set `PUPPETEER_CACHE_DIR` / `PUPPETEER_DOWNLOAD_PATH` to `/opt/render/project/src/render-chromium` if dashboard overrides blueprint.
3. Confirm build logs: `Chromium install complete` + `Wrote render-chromium/executable-path.txt`.
4. Confirm start logs: `CHROME_PATH resolved` or `recovered`.
5. Verify authenticated `POST /api/invoice/print-pdf` → `%PDF-`; Print Invoice; WhatsApp share PDF with **empty text**.
6. New sale → edit catalogue weight/making → sold list + invoice unchanged.
7. Auditor / sale #938 repair only after separate approval.

## Migration

Additive startup steps 189–192 on API boot. No manual prod SQL for schema. Optional description→`product_name` backfill remains approval-gated.
