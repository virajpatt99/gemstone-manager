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
 */
export async function attachCustomisedLineOrder(
  fulfilmentOrderId: number | null | undefined,
  productId: number,
  newOrderPayload: Record<string, unknown>,
  deps: CustomisedLineOrderDeps,
): Promise<number> {
  if (fulfilmentOrderId != null && fulfilmentOrderId > 0) return fulfilmentOrderId;
  const orderId = await deps.createOrder(newOrderPayload);
  await deps.patchOrder(orderId, { status: "in_progress", productId });
  await deps.patchOrder(orderId, { status: "ready" });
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
