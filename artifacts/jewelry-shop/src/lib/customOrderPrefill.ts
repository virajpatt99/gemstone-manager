/** Session draft used when recreating a custom order from a locked (e.g. cancelled) order. */
export const CUSTOM_ORDER_PREFILL_KEY = "mlj-custom-order-prefill";

export type CustomOrderPrefill = {
  customerId?: number | null;
  description?: string | null;
  category?: string | null;
  metalType?: string | null;
  purity?: string | null;
  netWeight?: string | number | null;
  grossWeight?: string | number | null;
  makingChargeType?: string | null;
  makingChargeValue?: string | number | null;
  agreedPrice?: string | number | null;
  notes?: string | null;
  sourceOrderId?: number | null;
};

/** Map an API/detail order row into a session prefill draft (no mutation of the source order). */
export function buildCustomOrderPrefillFromOrder(order: Record<string, unknown>, sourceOrderId?: number): CustomOrderPrefill {
  return {
    customerId: (order.customerId as number | null | undefined) ?? null,
    description: (order.description as string | null | undefined) ?? null,
    category: (order.category as string | null | undefined) ?? null,
    metalType: (order.metalType as string | null | undefined) ?? null,
    purity: (order.purity as string | null | undefined) ?? null,
    netWeight: (order.netWeight as string | number | null | undefined) ?? null,
    grossWeight: (order.grossWeight as string | number | null | undefined) ?? null,
    makingChargeType: (order.makingChargeType as string | null | undefined) ?? null,
    makingChargeValue: (order.makingChargeValue as string | number | null | undefined) ?? null,
    agreedPrice: (order.agreedPrice as string | number | null | undefined) ?? null,
    notes: (order.notes as string | null | undefined) ?? null,
    sourceOrderId: sourceOrderId ?? (typeof order.id === "number" ? order.id : null),
  };
}

export function storeCustomOrderPrefill(draft: CustomOrderPrefill): void {
  try {
    sessionStorage.setItem(CUSTOM_ORDER_PREFILL_KEY, JSON.stringify(draft));
  } catch {
    /* ignore quota / private mode */
  }
}

export function consumeCustomOrderPrefill(): CustomOrderPrefill | null {
  try {
    const raw = sessionStorage.getItem(CUSTOM_ORDER_PREFILL_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(CUSTOM_ORDER_PREFILL_KEY);
    const parsed = JSON.parse(raw) as CustomOrderPrefill;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** Statuses that may receive field edits via PATCH (API blocks linked / terminal orders). */
export function canEditCustomOrderFields(status: string): boolean {
  return (
    status === "requested"
    || status === "in_progress"
    || status === "ready"
    || status === "bill_draft"
  );
}

/** Owner may remove an unlinked draft (mirrors backend canOwnerDeleteDraftCustomOrder). */
export function canDeleteDraftCustomOrder(order: {
  status?: string | null;
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  if (order.saleId != null || order.replacementSaleId != null) return false;
  return canEditCustomOrderFields(String(order.status ?? ""));
}

export function isCustomOrderTerminalLocked(status: string): boolean {
  return (
    status === "cancelled"
    || status === "fulfilled"
    || status === "fulfilment_review"
    || status === "ready_for_rebill"
  );
}
