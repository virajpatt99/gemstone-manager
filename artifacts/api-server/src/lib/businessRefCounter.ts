import { sql, type SQL } from "drizzle-orm";
import type { BusinessRefCounterAdapter } from "@workspace/jewellery-items";

/**
 * Drizzle transaction executor (same shape as `inventoryReferences.ts` and route `tx` callbacks).
 * Must be the handle passed to `db.transaction(async (tx) => { … })` — never a separate pool/client.
 */
export type DbTransaction = {
  execute: (query: SQL) => Promise<{ rows: unknown[] }>;
};

/** Expected fragments in the counter upsert (for static/mock SQL shape tests). */
export const BUSINESS_REF_COUNTER_UPSERT_MARKERS = [
  "INSERT INTO business_ref_counters",
  "ON CONFLICT (namespace) DO UPDATE",
  "business_ref_counters.last_value + 1",
  "RETURNING last_value",
] as const;

/**
 * PostgreSQL-backed counter adapter for business reference allocation.
 *
 * Concurrency: each `reserveNext` runs one atomic upsert on `business_ref_counters` for the
 * namespace row; concurrent transactions block on that row and receive distinct `last_value`s.
 *
 * Rollback: if the surrounding transaction rolls back, the counter increment rolls back with it.
 */
export function createPostgresBusinessRefCounterAdapter(
  tx: DbTransaction,
): BusinessRefCounterAdapter {
  return {
    async reserveNext(namespace: string): Promise<number> {
      const ns = namespace.trim();
      if (!ns) {
        throw new Error("BUSINESS_REF_NAMESPACE_REQUIRED");
      }

      const result = await tx.execute(sql`
        INSERT INTO business_ref_counters (namespace, last_value)
        VALUES (${ns}, 1)
        ON CONFLICT (namespace) DO UPDATE
          SET last_value = business_ref_counters.last_value + 1
        RETURNING last_value
      `);

      const row = result.rows[0] as { last_value?: unknown } | undefined;
      if (!row) {
        throw new Error("BUSINESS_REF_COUNTER_FAILED: no row returned");
      }
      return parseBusinessRefCounterLastValue(row.last_value);
    },
  };
}

/** Parses `RETURNING last_value` from PostgreSQL (driver may return number or string). */
export function parseBusinessRefCounterLastValue(raw: unknown): number {
  if (raw === null || raw === undefined) {
    throw new Error("BUSINESS_REF_COUNTER_FAILED: missing last_value");
  }
  const n = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n) || n < 1 || Math.floor(n) !== n) {
    throw new Error(`BUSINESS_REF_COUNTER_FAILED: invalid last_value ${String(raw)}`);
  }
  return n;
}
