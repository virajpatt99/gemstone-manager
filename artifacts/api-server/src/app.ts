import express, { type Express } from "express";
import path from "path";
import cors from "cors";
import pinoHttp from "pino-http";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import router from "./routes";
import { logger } from "./lib/logger";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

const PgStore = connectPgSimple(session);

const app: Express = express();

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
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const store = new PgStore({
  conString: process.env.DATABASE_URL,
  tableName: "session",
  pruneSessionInterval: 60 * 60,
});

app.use(
  session({
    store,
    secret: process.env.SESSION_SECRET ?? "dev-secret-change-in-prod",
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

// Serve locally uploaded bill photos (fallback when object storage is not configured)
app.use("/api/uploads", express.static(path.join(process.cwd(), "uploads")));

app.use("/api", router);

// Ensure session table exists (required by connect-pg-simple)
db.execute(sql`
  CREATE TABLE IF NOT EXISTS "session" (
    "sid" varchar NOT NULL,
    "sess" json NOT NULL,
    "expire" timestamp(6) NOT NULL,
    CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
  )
`).then(() =>
  db.execute(sql`CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire")`)
).catch((err) => logger.error({ err }, "Failed to create session table"));

// Ensure extra columns exist (safe to run repeatedly)
db.execute(sql`ALTER TABLE historical_bills ADD COLUMN IF NOT EXISTS bill_type TEXT DEFAULT 'sales'`)
  .catch((err) => logger.error({ err }, "Failed to add bill_type column"));
db.execute(sql`ALTER TABLE historical_bills ADD COLUMN IF NOT EXISTS metal_type TEXT DEFAULT 'gold'`)
  .catch((err) => logger.error({ err }, "Failed to add metal_type column"));
db.execute(sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cash'`)
  .catch((err) => logger.error({ err }, "Failed to add payment_method column"));
db.execute(sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS metal_rate TEXT`)
  .catch((err) => logger.error({ err }, "Failed to add metal_rate column"));
db.execute(sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS metal_value TEXT`)
  .catch((err) => logger.error({ err }, "Failed to add metal_value column"));
db.execute(sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS making_charge_amount TEXT`)
  .catch((err) => logger.error({ err }, "Failed to add making_charge_amount column"));
db.execute(sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS making_charge_type TEXT DEFAULT 'fixed'`)
  .catch((err) => logger.error({ err }, "Failed to add making_charge_type column"));
db.execute(sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS making_charge_value TEXT`)
  .catch((err) => logger.error({ err }, "Failed to add making_charge_value column"));
db.execute(sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS gst_amount TEXT`)
  .catch((err) => logger.error({ err }, "Failed to add gst_amount column"));
db.execute(sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS sold_by INTEGER`)
  .catch((err) => logger.error({ err }, "Failed to add sold_by column"));
db.execute(sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS bill_photo_url TEXT`)
  .catch((err) => logger.error({ err }, "Failed to add bill_photo_url column"));
db.execute(sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode TEXT`)
  .catch((err) => logger.error({ err }, "Failed to add barcode column"));
db.execute(sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS metal_type TEXT DEFAULT 'gold'`)
  .catch((err) => logger.error({ err }, "Failed to add products.metal_type column"));
db.execute(sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS gross_weight TEXT`)
  .catch((err) => logger.error({ err }, "Failed to add gross_weight column"));
db.execute(sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS making_charge TEXT DEFAULT '0'`)
  .catch((err) => logger.error({ err }, "Failed to add making_charge column"));
db.execute(sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS making_charge_type TEXT DEFAULT 'fixed'`)
  .catch((err) => logger.error({ err }, "Failed to add making_charge_type column"));
db.execute(sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'in_stock'`)
  .catch((err) => logger.error({ err }, "Failed to add status column"));

export default app;
