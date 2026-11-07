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
 * Attach a customised bill line to a custom order.
 * - When `fulfilmentOrderId` is set (and still available), the line belongs to that order.
 * - Otherwise a new `bill_draft` order is created for this line only.
 * Multiple customised lines on one bill each keep their own order id.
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

/**
 * @deprecated Prefer collectLineCustomOrderIds — kept for single-order deep-link resolve.
 * An order being fulfilled is never replaced by one returned from the sheet.
 */
export function resolveSaleCustomOrderId(
  fulfilmentOrderId: number | null,
  currentOrderId: number | null,
  sheetOrderId: number | null | undefined,
): number | null {
  if (fulfilmentOrderId != null) return fulfilmentOrderId;
  return sheetOrderId ?? currentOrderId;
}

/** Unique custom-order IDs claimed by cart lines (order preserved by first appearance). */
export function collectLineCustomOrderIds(
  lineItems: Array<{ customOrderId?: number | null }>,
): number[] {
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const it of lineItems) {
    const id = it.customOrderId;
    if (id == null || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Whether the fulfilment order is still free to claim by the next Customised add.
 * Once a cart line already holds that id, further customised items create new drafts
 * (or attach to a newly selected billable order).
 */
export function fulfilmentOrderAvailableForNextLine(
  fulfilmentOrderId: number | null | undefined,
  lineItems: Array<{ customOrderId?: number | null }>,
): number | null {
  if (fulfilmentOrderId == null || fulfilmentOrderId <= 0) return null;
  if (lineItems.some((it) => it.customOrderId === fulfilmentOrderId)) return null;
  return fulfilmentOrderId;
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
 * Cancel a sheet-created bill draft when the cart line is removed.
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
