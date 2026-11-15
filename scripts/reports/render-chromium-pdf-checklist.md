# Render checklist — Chromium invoice PDF (do not apply from this doc)

Repo blueprint (`render.yaml`) now:

1. Builds shop + API.
2. Runs `REQUIRE_RENDER_CHROME=1 node scripts/install-render-chromium.mjs` → `.chrome/`.
3. Starts via `node scripts/start-api-with-chrome.mjs` (auto-sets `CHROME_PATH` from cache when unset).
4. Lists optional dashboard `CHROME_PATH` and `DATABASE_SSL_CA` (`sync: false`).

## Dashboard items (manual; not applied by agents)

| Variable | Notes |
|----------|--------|
| `DATABASE_URL` | Session pooler user `postgres.<project-ref>` (bare `postgres` rejected in prod) |
| `DATABASE_SSL_CA` | PEM CA when verified TLS required |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | secrets |
| `SESSION_SECRET` | secret |
| `CHROME_PATH` | optional override after first deploy if cache path differs |
| `NODE_ENV` | `production` (blueprint) |

## Verification after a future deploy (not done now)

1. `/api/healthz` → 200 + expected production DB name.
2. Authenticated `POST /api/invoice/print-pdf` → `application/pdf` + `%PDF-`.
3. Missing Chrome → **503** with client-safe message (no filesystem paths).
4. Unauthenticated → **401**.

**Do not claim production PDF works until the above is verified on Render.**
