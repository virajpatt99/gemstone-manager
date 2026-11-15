# Hotfix 2 — PDF/WhatsApp + custom-order list status

Base: production deploy `5f5eac7` (PR #7). Local fixes uncommitted until approved.

## 1. Production PDF error (most likely)

User-facing toast still shows the generic 503 message with `Code: CHROME_MISSING` or `Code: LAUNCH_FAILED` (sales detail already surfaces `result.code`).

**Root causes after PR #7:**

1. **Root-level `render-chromium/chrome` shim** was written into the marker and preferred by discovery. That decoy is not a Chrome-for-Testing install directory, so launch fails (`LAUNCH_FAILED`) or resolution is wrong.
2. **Missing OS shared libraries** on Render’s native Node image (`libnss3`, `libgbm`, etc.). Binary can exist while `--version` / puppeteer launch fails → `LAUNCH_FAILED`. Same client message as before if UI only shows the soft text.
3. Optional: stale dashboard `CHROME_PATH` under `.chrome/` still preferred when the file exists.

## 2. Chromium fix in this hotfix

- Install marker = **nested** `chrome-linux64/chrome` only; remove root shims; build fails if `--version` probe fails (`REQUIRE_RENDER_CHROME=1`).
- `render.yaml` installs Chrome OS libs via `apt-get` before browser download.
- Start script probes `--version`, recovers missing env, **replaces** legacy `.chrome` env when `render-chromium` exists.
- API resolver skips cache-root decoys and prefers nested linux64 path; ignores legacy `.chrome` env when cache is present.

## 3. Custom-order list/detail mismatch

**Cause:** list card replaced status with hardcoded “Sale Voided · Awaiting Owner Approval” whenever `fulfilmentSaleVoided` was true — even when `status === "fulfilled"`. Detail chip correctly showed `STATUS_KEYS[status]` (Fulfilled) plus a separate void banner.

**Fix:** list uses the same authoritative `order.status` label as detail; void is a secondary annotation (`Linked sale voided`). Sale #938 records untouched.

## 4. Remaining production actions (after merge/deploy — not done here)

1. Clear Render dashboard `CHROME_PATH` if set to `.chrome/...`.
2. Confirm build logs: apt libs OK, `Chromium --version OK`, marker path contains `chrome-linux64/chrome`.
3. Confirm start logs: `CHROME_PATH resolved` + `Chromium runtime probe OK`.
4. Authenticated print-pdf → `%PDF-`; WhatsApp share PDF with empty text.
5. Custom-order list card for a fulfilled order shows Fulfilled (void annotation only if linked sale voided).
