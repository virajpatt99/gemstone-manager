import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";
import { resolveDatabaseConnectionString } from "./resolveDatabaseUrl";

const { Pool } = pg;

if (!process.env.DATABASE_URL?.trim()) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

const connectionString = resolveDatabaseConnectionString(process.env.DATABASE_URL);
if (connectionString !== process.env.DATABASE_URL.trim()) {
  process.env.DATABASE_URL = connectionString;
}

export const pool = new Pool({ connectionString });
export const db = drizzle(pool, { schema });

export * from "./schema";
