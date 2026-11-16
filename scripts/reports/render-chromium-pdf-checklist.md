# Chromium invoice PDF — native vs Docker staging

## Production (untouched)

- Service: `gemstone-manager` / dashboard `srv-darb6ao93c1s73eted1g`
- Blueprint file: **`render.yaml`** (native Node) — do not sync staging Docker into this Blueprint.
- Known gap: native cannot reliably apt-install Chrome libs; Sparticuz needs NSS on non-Lambda hosts.

## Staging (Docker + Debian Chromium)

- Blueprint file: **`render.staging.yaml`** → service name **`gemstone-manager-staging`**
- Image: root **`Dockerfile`** (`node:22-bookworm-slim` + Debian `chromium` + Liberation/Noto fonts)
- Entrypoint: `scripts/docker-entrypoint.sh` sets `CHROME_PATH` and `REQUIRE_SYSTEM_CHROME=1`
- PDF launch source must be **`system`** (not Sparticuz)
- `@sparticuz/chromium` remains a dependency for optional non-Docker fallback when `REQUIRE_SYSTEM_CHROME` is unset; Docker staging never uses it

See **`scripts/reports/render-staging-docker.md`** for create-service steps.

## Reports Excel

Sales Reports UI is Excel only. Export SQL uses `p.category::text` (keep this fix).

## Verification after staging deploy (not done until operator deploys)

1. `/api/healthz` → 200 + staging DB name
2. Start logs: `CHROME_PATH=…` + `Chromium runtime probe OK`
3. Authenticated `POST /api/invoice/print-pdf` → `%PDF-` + log `source: "system"`
4. Excel export All / Gold / Silver
5. Production URL and env remain unchanged
