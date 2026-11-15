# Render checklist — Chromium invoice PDF (do not apply from this doc)

## Root cause of production `CHROME_MISSING`

Render’s build→runtime handoff does **not** reliably keep hidden browser caches (e.g. `/opt/render/.cache`, sometimes `.chrome/`). The browser was installed at build time but missing or unresolved at start, so `resolveChromeExecutable()` threw `CHROME_MISSING`.

## Repo blueprint (`render.yaml`) now

1. Builds shop + API.
2. Runs `REQUIRE_RENDER_CHROME=1 node scripts/install-render-chromium.mjs` → installs into non-hidden `render-chromium/` and writes `render-chromium/executable-path.txt`.
3. Starts via `node scripts/start-api-with-chrome.mjs` (reads marker / searches `render-chromium`, recovers bad `CHROME_PATH`).
4. Env: `PUPPETEER_CACHE_DIR` / `PUPPETEER_DOWNLOAD_PATH` = `/opt/render/project/src/render-chromium`.
5. Optional dashboard `CHROME_PATH` (`sync: false`) — leave unset unless overriding after a successful deploy.
6. Lists `DATABASE_SSL_CA` (`sync: false`).

## Dashboard items (manual; not applied by agents)

| Variable | Notes |
|----------|--------|
| `DATABASE_URL` | Session pooler user `postgres.<project-ref>` |
| `DATABASE_SSL_CA` | PEM CA when verified TLS required |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | secrets |
| `SESSION_SECRET` | secret |
| `CHROME_PATH` | optional override; prefer auto-resolve from marker |
| `NODE_ENV` | `production` (blueprint) |

## Verification after a future deploy (not done now)

1. `/api/healthz` → 200 + expected production DB name.
2. Authenticated `POST /api/invoice/print-pdf` → `application/pdf` + `%PDF-`.
3. Print Invoice + WhatsApp share of the same PDF; WhatsApp share **text remains empty**.
4. Missing Chrome → **503** with client-safe message (no filesystem paths).
5. Unauthenticated → **401**.

**Do not claim production PDF works until the above is verified on Render.**
