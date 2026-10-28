import { connectionStringForLocalPool } from "./lib/business-ref-local-db.mjs";

const base =
  process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim() ||
  "postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify";

process.stdout.write(connectionStringForLocalPool(base));
