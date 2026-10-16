export const CUSTOM_ORDER_STATUSES = [
  "requested",
  "in_progress",
  "ready",
  "fulfilled",
  "fulfilment_review",
  "ready_for_rebill",
  "cancelled",
] as const;

export type CustomOrderStatus = (typeof CUSTOM_ORDER_STATUSES)[number];

export function isCustomOrderStatus(value: string): value is CustomOrderStatus {
  return (CUSTOM_ORDER_STATUSES as readonly string[]).includes(value);
}

/** Staff may change status manually; fulfilled is set only when linking a sale. */
export function canTransitionCustomOrderStatus(from: string, to: string): boolean {
  if (from === to) return true;
  if (
    from === "fulfilled"
    || from === "cancelled"
    || from === "fulfilment_review"
    || from === "ready_for_rebill"
  ) {
    return false;
  }
  if (to === "fulfilled" || to === "fulfilment_review" || to === "ready_for_rebill") return false;

  const allowed: Record<string, CustomOrderStatus[]> = {
    requested: ["in_progress", "cancelled"],
    in_progress: ["ready", "cancelled", "requested"],
    ready: ["in_progress", "cancelled"],
  };
  return allowed[from]?.includes(to as CustomOrderStatus) ?? false;
}

export function canFulfilCustomOrder(order: {
  status: string;
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  if (order.status === "cancelled" || order.status === "fulfilment_review") return false;
  if (order.replacementSaleId != null) return false;
  if (order.status === "ready_for_rebill") {
    return order.saleId != null;
  }
  if (order.status === "fulfilled") return false;
  if (order.saleId != null) return false;
  return order.status === "ready" || order.status === "in_progress";
}

export function isRebillFulfilment(order: {
  status: string;
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  return order.status === "ready_for_rebill" && order.saleId != null && order.replacementSaleId == null;
}

export function validateCustomOrderSaleLink(
  order: {
    id: number;
    customerId: number;
    status: string;
    saleId?: number | null;
    replacementSaleId?: number | null;
  },
  saleCustomerId: number,
): string | null {
  if (order.replacementSaleId != null) {
    return "A replacement bill is already linked to this order";
  }
  if (isRebillFulfilment(order)) {
    if (order.customerId !== saleCustomerId) {
      return "Sale customer must match the custom order customer";
    }
    return null;
  }
  if (order.saleId != null) {
    return "Custom order is already linked to a sale";
  }
  if (!canFulfilCustomOrder(order)) {
    return "Custom order cannot be fulfilled in its current status";
  }
  if (order.customerId !== saleCustomerId) {
    return "Sale customer must match the custom order customer";
  }
  return null;
}

export function canApproveRebill(order: { status: string; replacementSaleId?: number | null }): boolean {
  return order.status === "fulfilment_review" && order.replacementSaleId == null;
}
