import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

/** Lightweight PostgreSQL connectivity probe using the shared application pool. */
export async function pingDatabase(): Promise<void> {
  await db.execute(sql`SELECT 1`);
}
