/** Session draft used when recreating a custom order from a locked (e.g. cancelled) order. */
export const CUSTOM_ORDER_PREFILL_KEY = "mlj-custom-order-prefill";

export type CustomOrderPrefill = {
  customerId?: number | null;
  description?: string | null;
  purity?: string | null;
  netWeight?: string | number | null;
  grossWeight?: string | number | null;
  agreedPrice?: string | number | null;
  notes?: string | null;
  sourceOrderId?: number | null;
};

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

/** Statuses that may receive field edits via PATCH (API blocks fulfilled/cancelled). */
export function canEditCustomOrderFields(status: string): boolean {
  return status === "requested" || status === "in_progress" || status === "ready";
}

export function isCustomOrderTerminalLocked(status: string): boolean {
  return (
    status === "cancelled"
    || status === "fulfilled"
    || status === "fulfilment_review"
    || status === "ready_for_rebill"
  );
}
