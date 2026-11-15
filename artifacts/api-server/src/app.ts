import express, { type Express } from "express";
import path from "path";
import fs from "fs";
import pinoHttp from "pino-http";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { pool } from "@workspace/db";
import router from "./routes";
import { logger } from "./lib/logger";
import { validateAppConfig, getSessionSecret } from "./lib/config";
import { configureCors } from "./lib/corsMiddleware";
import { csrfOriginGuard } from "./middlewares/csrfOriginGuard";

validateAppConfig();

const PgStore = connectPgSimple(session);

const app: Express = express();

// Render terminates TLS at the edge; trust the first proxy hop for req.secure / req.protocol / req.ip.
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
configureCors(app);
// Invoice print-PDF posts full HTML (logos may be inlined later); keep headroom above Express default 100kb.
app.use(express.json({ limit: "3mb" }));
app.use(express.urlencoded({ extended: true, limit: "3mb" }));

// Reuse the shared @workspace/db Pool so session store gets the same TLS/CA config.
// connect-pg-simple@10 documents `pool` as the recommended option (verified in package README/index.js).
const store = new PgStore({
  pool,
  tableName: "session",
  pruneSessionInterval: 60 * 60,
});

app.use(
  session({
    store,
    secret: getSessionSecret(),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    },
  }),
);

app.use("/api", csrfOriginGuard, router);

// Serve the built frontend in production (single-service deploy: API + UI on the
// same origin, so the session cookie works without CORS/cross-site cookie hacks).
// Skipped in dev (no build present) — Vite serves the UI there.
const clientDist = process.env.CLIENT_DIST_PATH || path.join(process.cwd(), "artifacts/jewelry-shop/dist/public");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  // SPA fallback: any non-API GET returns index.html so client-side routing works.
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    res.sendFile(path.join(clientDist, "index.html"));
  });
  logger.info({ clientDist }, "Serving frontend static files");
}

/** connect-pg-simple store; exposed for graceful shutdown pool cleanup in index.ts. */
export { store as sessionStore };

export default app;
