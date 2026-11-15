/**
 * Active HUID ownership: in-stock inventory pieces and non-voided sale lines.
 * Voided sales keep sale_items.huid for history but do not block reuse.
 */
import { sql } from "drizzle-orm";
import {
  isActiveInventoryHuidOwner,
  normalizeHuid,
  shouldReleaseProductHuidAfterVoid,
} from "./huid";

export type HuidTx = { execute: (query: unknown) => Promise<{ rows: unknown[] }> };

export type ActiveHuidOwner =
  | { kind: "product"; productId: number }
  | { kind: "sale"; saleId: number; saleItemId: number };

export type AssertActiveHuidOptions = {
  /** Product being created/updated/sold — may already carry this HUID. */
  exceptProductId?: number | null;
  /** Sale being created/voided — its lines must not self-block. */
  exceptSaleId?: number | null;
};

export { isActiveInventoryHuidOwner, shouldReleaseProductHuidAfterVoid };

export async function findActiveHuidOwner(
  tx: HuidTx,
  huidRaw: string,
  opts: AssertActiveHuidOptions = {},
): Promise<ActiveHuidOwner | null> {
  const huid = normalizeHuid(huidRaw);
  if (!huid) return null;

  const exceptProductId =
    opts.exceptProductId != null && Number.isFinite(opts.exceptProductId) && opts.exceptProductId > 0
      ? opts.exceptProductId
      : null;
  const exceptSaleId =
    opts.exceptSaleId != null && Number.isFinite(opts.exceptSaleId) && opts.exceptSaleId > 0
      ? opts.exceptSaleId
      : null;

  const inventory = exceptProductId == null
    ? await tx.execute(sql`
        SELECT id
        FROM products
        WHERE upper(btrim(huid)) = ${huid}
          AND quantity > 0
          AND COALESCE(status, '') <> 'sold'
          AND deactivated_at IS NULL
        LIMIT 1
        FOR UPDATE
      `)
    : await tx.execute(sql`
        SELECT id
        FROM products
        WHERE upper(btrim(huid)) = ${huid}
          AND id <> ${exceptProductId}
          AND quantity > 0
          AND COALESCE(status, '') <> 'sold'
          AND deactivated_at IS NULL
        LIMIT 1
        FOR UPDATE
      `);
  const invRow = inventory.rows[0] as { id?: number } | undefined;
  if (invRow?.id != null) {
    return { kind: "product", productId: Number(invRow.id) };
  }

  // sale_status is a PG enum — never COALESCE to '' (casts '' → enum and errors).
  const sales = exceptSaleId == null
    ? await tx.execute(sql`
        SELECT si.id AS sale_item_id, s.id AS sale_id
        FROM sale_items si
        INNER JOIN sales s ON s.id = si.sale_id
        WHERE upper(btrim(si.huid)) = ${huid}
          AND s.status <> 'voided'
          AND s.voided_at IS NULL
        LIMIT 1
        FOR UPDATE OF si, s
      `)
    : await tx.execute(sql`
        SELECT si.id AS sale_item_id, s.id AS sale_id
        FROM sale_items si
        INNER JOIN sales s ON s.id = si.sale_id
        WHERE upper(btrim(si.huid)) = ${huid}
          AND s.id <> ${exceptSaleId}
          AND s.status <> 'voided'
          AND s.voided_at IS NULL
        LIMIT 1
        FOR UPDATE OF si, s
      `);
  const saleRow = sales.rows[0] as { sale_item_id?: number; sale_id?: number } | undefined;
  if (saleRow?.sale_id != null) {
    return {
      kind: "sale",
      saleId: Number(saleRow.sale_id),
      saleItemId: Number(saleRow.sale_item_id),
    };
  }

  return null;
}

/** Transaction-scoped lock so concurrent assigns of the same HUID serialize safely. */
export async function lockHuidForAssignment(tx: HuidTx, huidRaw: string): Promise<void> {
  const huid = normalizeHuid(huidRaw);
  if (!huid) return;
  // hashtext is stable for the session; xact lock releases on commit/rollback.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`huid:${huid}`}))`);
}

/** Throws Error("HUID_TAKEN") when another active inventory/sale owns the HUID. */
export async function assertActiveHuidAvailable(
  tx: HuidTx,
  huidRaw: string,
  opts: AssertActiveHuidOptions = {},
): Promise<void> {
  await lockHuidForAssignment(tx, huidRaw);
  const owner = await findActiveHuidOwner(tx, huidRaw, opts);
  if (owner != null) {
    throw new Error("HUID_TAKEN");
  }
}

/**
 * Clear products.huid when void released the sale claim and no active owner remains.
 * Leaves sale_items.huid untouched for invoice history.
 */
export async function releaseProductHuidIfUnowned(
  tx: HuidTx,
  args: {
    productId: number;
    huid: string;
    productStillActiveOwner: boolean;
    /** Voided (or being voided) sale — must not count as an active owner. */
    exceptSaleId?: number | null;
  },
): Promise<{ released: boolean }> {
  const huid = normalizeHuid(args.huid);
  if (!huid) return { released: false };

  const other = await findActiveHuidOwner(tx, huid, {
    exceptProductId: args.productId,
    exceptSaleId: args.exceptSaleId ?? null,
  });
  if (!shouldReleaseProductHuidAfterVoid({
    productStillActiveOwner: args.productStillActiveOwner,
    otherActiveOwner: other,
  })) {
    return { released: false };
  }

  // Clear even when stock was restored (qty > 0). Void released the sale claim;
  // keeping products.huid would block replacement bills with the same HUID.
  // sale_items.huid stays intact for invoice history.
  const updated = await tx.execute(sql`
    UPDATE products
    SET huid = NULL, updated_at = now()
    WHERE id = ${args.productId}
      AND upper(btrim(huid)) = ${huid}
    RETURNING id
  `);
  return { released: updated.rows.length > 0 };
}
