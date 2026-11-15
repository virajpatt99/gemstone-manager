/**
 * Shared custom-order status presentation for list cards and detail chips.
 * Authoritative label always comes from order.status. Voided linked sales are
 * annotated separately — never replace a Fulfilled chip with a void label.
 */

export function customOrderStatusKey(status: string | null | undefined): string {
  return String(status ?? "").trim() || "requested";
}

/** Secondary annotation when a linked fulfilment sale is voided (or review required). */
export function customOrderVoidAnnotation(order: {
  status?: string | null;
  fulfilmentSaleVoided?: boolean | null;
}): string | null {
  const status = customOrderStatusKey(order.status);
  if (status === "fulfilment_review") {
    // Status chip already conveys review/voided-sale meaning via i18n.
    return null;
  }
  if (order.fulfilmentSaleVoided) {
    return "Linked sale voided";
  }
  return null;
}
