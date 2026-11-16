# Suvarna / Gemstone Manager — Docker image for Render STAGING (Debian Chromium).
# Production native Node service is unchanged; use render.staging.yaml for this image.
#
# Multi-stage: deps → build (shop + API) → runtime (Chromium + Node).

# ── Stage 1: install workspace dependencies ───────────────────────────
FROM node:22-bookworm-slim AS deps

RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates \
    python3 \
    make \
    g++ \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@11.15.0 --activate

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY tsconfig.json tsconfig.base.json ./
COPY artifacts ./artifacts
COPY lib ./lib
COPY scripts ./scripts

# Frozen lockfile install (devDeps needed for Vite/esbuild builds).
RUN pnpm install --frozen-lockfile --prod=false

# ── Stage 2: build jewelry-shop + api-server ──────────────────────────
FROM deps AS build

WORKDIR /app

ENV NODE_ENV=production

RUN PORT=5173 BASE_PATH=/ pnpm --filter @workspace/jewelry-shop build \
  && pnpm --filter @workspace/api-server build

# ── Stage 3: runtime with Debian Chromium ─────────────────────────────
FROM node:22-bookworm-slim AS runtime

RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates \
    chromium \
    fonts-liberation \
    fonts-noto-core \
    fonts-noto-color-emoji \
    fonts-noto-ui-core \
  && rm -rf /var/lib/apt/lists/*

# Verify Chromium is present and record the real binary path (do not assume).
RUN set -eux; \
  CHROME_BIN="$(command -v chromium || command -v chromium-browser || true)"; \
  test -n "$CHROME_BIN"; \
  test -x "$CHROME_BIN"; \
  "$CHROME_BIN" --version --no-sandbox --disable-gpu; \
  ln -sf "$CHROME_BIN" /usr/local/bin/suvarna-chromium; \
  echo "$CHROME_BIN" > /etc/suvarna-chrome-path

ENV NODE_ENV=production \
    REQUIRE_SYSTEM_CHROME=1 \
    CHROME_PATH=/usr/local/bin/suvarna-chromium \
    PUPPETEER_SKIP_DOWNLOAD=1 \
    CLIENT_DIST_PATH=/app/artifacts/jewelry-shop/dist/public

WORKDIR /app

# Copy built monorepo + pnpm node_modules (symlink layout preserved).
COPY --from=build /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml /app/.npmrc ./
COPY --from=build /app/tsconfig.json /app/tsconfig.base.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/artifacts ./artifacts
COPY --from=build /app/lib ./lib
COPY --from=build /app/scripts ./scripts

# Normalize entrypoint line endings (Windows checkouts). Keep workspace src —
# package exports (e.g. @workspace/db) point at TypeScript sources; API dist is bundled.
RUN sed -i 's/\r$//' /app/scripts/docker-entrypoint.sh \
  && chmod +x /app/scripts/docker-entrypoint.sh \
  && rm -rf /tmp/* \
  && CHROME_REAL="$(cat /etc/suvarna-chrome-path)" \
  && test -x "$CHROME_REAL" \
  && "$CHROME_REAL" --version --no-sandbox --disable-gpu \
  && echo "Docker Chromium executable: $CHROME_REAL"

# Render injects PORT at runtime. Default for local docker run only.
ENV PORT=10000

EXPOSE 10000

ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
CMD ["node", "artifacts/api-server/dist/index.mjs"]
