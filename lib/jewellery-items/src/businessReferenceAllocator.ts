import {
  formatMaterialLotDisplayCode,
  formatProductDisplayCode,
  formatPurchaseDisplayNumber,
  formatSaleInvoiceNumber,
  resolveProductDisplayPrefix,
  type NumberingJewelleryCategory,
  type ProductDisplayPrefix,
} from "./businessReferenceNumbering";
import {
  type InvoiceBook,
  purchaseCounterNamespace,
  saleInvoiceCounterNamespace,
} from "./invoiceBook";

/**
 * @deprecated Shared legacy namespace — Phase 1 uses {@link saleInvoiceCounterNamespace}.
 * Kept for older tests/docs; new allocations must pass an invoice book.
 */
export const SALE_INVOICE_COUNTER_NAMESPACE = "MLJ";

/**
 * @deprecated Shared legacy namespace — Phase 1 uses {@link purchaseCounterNamespace}.
 */
export const PURCHASE_COUNTER_NAMESPACE = "PUR";

/** Counter namespace for material lots without a linked purchase (`LOT-001`, …). */
export const MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE = "LOT:ORPHAN";

/**
 * Transaction-scoped counter adapter for a future PostgreSQL implementation.
 *
 * Contract (Stage 2+ — not implemented here):
 * - The API route runs inside an existing `db.transaction(async (tx) => { … })`.
 * - For each allocation, the adapter executes one atomic statement in that same transaction, e.g.:
 *   `INSERT INTO business_ref_counters (namespace, last_value) VALUES ($1, 1)
 *    ON CONFLICT (namespace) DO UPDATE
 *      SET last_value = business_ref_counters.last_value + 1
 *    RETURNING last_value`
 *   or `UPDATE business_ref_counters SET last_value = last_value + 1
 *       WHERE namespace = $1 RETURNING last_value` after ensuring the row exists with `FOR UPDATE`.
 * - `namespace` must be stable for the life of the counter (product prefix `GR`, purchase `PUR:GOLD`,
 *   per-purchase lots `LOT:PUR-0001`, orphans `LOT:ORPHAN`).
 * - Returned value is the **new** sequence (first allocation → `1`).
 * - Concurrent transactions must not receive the same value (row-level lock / single UPDATE).
 */
export interface BusinessRefCounterAdapter {
  reserveNext(namespace: string): Promise<number>;
}

export function materialLotCounterNamespace(purchaseNumber: string | null | undefined): string {
  const pur = String(purchaseNumber ?? "").trim();
  return pur ? `LOT:${pur}` : MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE;
}

export type AllocateProductDisplayCodeInput = {
  itemTypeKey?: string | null;
  metalType?: string | null;
  jewelleryCategory?: NumberingJewelleryCategory | null;
  legacyCategory?: string | null;
};

export async function allocateProductDisplayCode(
  adapter: BusinessRefCounterAdapter,
  input: AllocateProductDisplayCodeInput,
): Promise<{ displayCode: string; prefix: ProductDisplayPrefix; sequence: number }> {
  const prefix = resolveProductDisplayPrefix(input);
  const sequence = await adapter.reserveNext(prefix);
  return {
    displayCode: formatProductDisplayCode(prefix, sequence),
    prefix,
    sequence,
  };
}

export async function allocatePurchaseNumber(
  adapter: BusinessRefCounterAdapter,
  book: InvoiceBook,
): Promise<string> {
  const sequence = await adapter.reserveNext(purchaseCounterNamespace(book));
  return formatPurchaseDisplayNumber(sequence);
}

export async function allocateSaleInvoiceNumber(
  adapter: BusinessRefCounterAdapter,
  book: InvoiceBook,
): Promise<string> {
  const sequence = await adapter.reserveNext(saleInvoiceCounterNamespace(book));
  return formatSaleInvoiceNumber(sequence);
}

export async function allocateMaterialLotCode(
  adapter: BusinessRefCounterAdapter,
  input: { purchaseNumber?: string | null },
): Promise<{ lotCode: string; sequence: number; namespace: string }> {
  const namespace = materialLotCounterNamespace(input.purchaseNumber);
  const sequence = await adapter.reserveNext(namespace);
  const lotCode = formatMaterialLotDisplayCode({
    sequence,
    purchaseDisplayNumber: input.purchaseNumber ?? null,
  });
  return { lotCode, sequence, namespace };
}

/** In-memory adapter for tests and offline planners. Not for production concurrency. */
export function createInMemoryBusinessRefCounterAdapter(
  initialLastValue: Record<string, number> = {},
): BusinessRefCounterAdapter & { getLastValue(namespace: string): number } {
  const counters = new Map<string, number>(Object.entries(initialLastValue));

  return {
    async reserveNext(namespace: string): Promise<number> {
      const key = namespace.trim();
      if (!key) throw new Error("Business ref counter namespace is required");
      const next = (counters.get(key) ?? 0) + 1;
      counters.set(key, next);
      return next;
    },
    getLastValue(namespace: string): number {
      return counters.get(namespace.trim()) ?? 0;
    },
  };
}
