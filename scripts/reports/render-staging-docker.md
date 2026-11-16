# Staging deployment — Docker + Debian Chromium (do not apply to production)

Production service `gemstone-manager` / `srv-darb6ao93c1s73eted1g` and `render.yaml` stay on native Node until a separate approved cutover.

## Why Docker

Render native Node cannot `apt-get` OS packages (read-only). `@sparticuz/chromium` still needs `libnss3` / NSPR on non-Lambda hosts. Staging uses Debian `chromium` inside a Docker image.

## Create a new staging service (manual)

1. Ensure branch `staging` contains this Docker work (after review/merge). Auto-deploy **OFF**.
2. Render Dashboard → **New** → **Web Service** (or Blueprint with path **`render.staging.yaml`**).
3. Connect the same GitHub repo; select branch **`staging`**.
4. Runtime: **Docker**.
5. Dockerfile path: `./Dockerfile` · Context: `.`
6. Health check: `/api/healthz`
7. Region: Singapore · Plan: Starter (or Free for short tests).
8. Service name: **`gemstone-manager-staging`** (must not reuse production name).

### Environment variables (staging secrets only)

| Variable | Required | Notes |
|----------|----------|--------|
| `NODE_ENV` | yes | `production` |
| `DATABASE_URL` | yes | **Staging** Session pooler URI — never production |
| `DATABASE_SSL_CA` | recommended | Staging PEM CA when verified TLS required |
| `SUPABASE_URL` | yes | Staging project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Staging service_role |
| `SESSION_SECRET` | yes | Unique staging secret |
| `PORT` | injected | Render sets this; do not hardcode |
| `CHROME_PATH` | optional | Image entrypoint resolves Debian Chromium; leave unset unless overriding |
| `REQUIRE_SYSTEM_CHROME` | set in image/`render.staging.yaml` | `1` — no Sparticuz fallback |
| `CLIENT_DIST_PATH` | set in image | `/app/artifacts/jewelry-shop/dist/public` |

`SUPABASE_ANON_KEY` is **not** required by the API server (service role only). Do not paste production secret values into git.

### After deploy — Chromium logs

Look for:
- `CHROME_PATH=/usr/bin/chromium` (or the resolved path)
- `Chromium runtime probe OK: Chromium …`

### Authenticated invoice PDF test

1. Log in as staging staff.
2. Open a sale → Print / Download PDF (or `POST /api/invoice/print-pdf` with session cookie).
3. Response: `application/pdf`, body starts with `%PDF-`.
4. Server log: `source: "system"` (not `sparticuz`).

### Excel export smoke (Gold / Silver / All)

On Reports → Export Excel for All Metals, Gold, and Silver. Expect HTTP 200 `.xlsx` (category COALESCE uses `p.category::text`).

## Local Docker verification (before staging)

```bash
docker build -t suvarna-staging:local .
docker run --rm suvarna-staging:local /usr/local/bin/suvarna-chromium --version --no-sandbox
# PDF probe script (see scripts/docker-verify-pdf.mjs) mounted or baked for CI
```

## Production

Do **not** sync `render.staging.yaml` to the production Blueprint. Do **not** change production env or deploy from this doc.
