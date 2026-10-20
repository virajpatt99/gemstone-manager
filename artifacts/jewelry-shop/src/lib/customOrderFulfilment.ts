/** Status for orders created by New Sale → Customised before the sale commits. */
export const BILL_DRAFT_STATUS = "bill_draft" as const;

/** `?customOrderId=` on New Sale: the existing order this bill fulfils, or null for an ordinary bill. */
export function parseFulfilmentOrderId(search: string): number | null {
  const raw = new URLSearchParams(search).get("customOrderId");
  if (!raw) return null;
  const id = parseInt(raw, 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export type CustomisedLineOrderDeps = {
  createOrder: (payload: Record<string, unknown>) => Promise<number>;
  patchOrder: (id: number, patch: Record<string, unknown>) => Promise<void>;
};

/**
 * A sale links to at most one custom order. While fulfilling an existing order the Customised
 * line belongs to that order; a new order is registered only on an ordinary bill.
 *
 * New bill-created orders stay in `bill_draft` (with productId) until POST /sales succeeds and
 * marks them fulfilled. They are never advanced to `ready` before the sale commits.
 */
export async function attachCustomisedLineOrder(
  fulfilmentOrderId: number | null | undefined,
  productId: number,
  newOrderPayload: Record<string, unknown>,
  deps: CustomisedLineOrderDeps,
): Promise<number> {
  // Fulfilment of an existing order: still bind the bill-line product so design photos resolve.
  if (fulfilmentOrderId != null && fulfilmentOrderId > 0) {
    await deps.patchOrder(fulfilmentOrderId, { productId });
    return fulfilmentOrderId;
  }
  const orderId = await deps.createOrder(newOrderPayload);
  await deps.patchOrder(orderId, { status: BILL_DRAFT_STATUS, productId });
  return orderId;
}

/** Order ID sent with the sale; an order being fulfilled is never replaced by one returned from the sheet. */
export function resolveSaleCustomOrderId(
  fulfilmentOrderId: number | null,
  currentOrderId: number | null,
  sheetOrderId: number | null | undefined,
): number | null {
  if (fulfilmentOrderId != null) return fulfilmentOrderId;
  return sheetOrderId ?? currentOrderId;
}

/**
 * Whether a cart-held custom order was created for this bill (vs fulfilling an existing shop order).
 * Fulfilment orders must never be cancelled when the user removes a line or abandons the draft.
 */
export function isSheetCreatedBillDraft(
  orderId: number | null | undefined,
  fulfilmentOrderId: number | null | undefined,
  sheetCreatedOrderIds: Iterable<number>,
): boolean {
  if (orderId == null || orderId <= 0) return false;
  if (fulfilmentOrderId != null && orderId === fulfilmentOrderId) return false;
  for (const id of sheetCreatedOrderIds) {
    if (id === orderId) return true;
  }
  return false;
}

/**
 * Cancel a sheet-created bill draft when the cart line is removed or replaced.
 * No-op for fulfilment orders. Does not delete products.
 */
export async function abandonSheetCreatedBillDraft(
  orderId: number | null | undefined,
  opts: {
    fulfilmentOrderId?: number | null;
    sheetCreatedOrderIds: Iterable<number>;
    cancelOrder: (id: number) => Promise<void>;
  },
): Promise<{ cancelled: boolean }> {
  if (!isSheetCreatedBillDraft(orderId, opts.fulfilmentOrderId, opts.sheetCreatedOrderIds)) {
    return { cancelled: false };
  }
  await opts.cancelOrder(orderId!);
  return { cancelled: true };
}
