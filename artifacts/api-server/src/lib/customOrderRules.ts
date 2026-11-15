export const CUSTOM_ORDER_STATUSES = [
  "requested",
  "in_progress",
  "ready",
  /** Pre-sale draft from Add to Bill; eligible for fulfilment, not shop-ready. */
  "bill_draft",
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
    requested: ["in_progress", "cancelled", "bill_draft"],
    in_progress: ["ready", "cancelled", "requested"],
    ready: ["in_progress", "cancelled"],
    // Bill drafts: cancel if abandoned, or leave for sale to fulfil (sale bypasses this map).
    bill_draft: ["cancelled"],
  };
  return allowed[from]?.includes(to as CustomOrderStatus) ?? false;
}

/** Statuses treated as editable/removable drafts when not linked to a bill/sale. */
export const DRAFT_CUSTOM_ORDER_STATUSES: readonly CustomOrderStatus[] = [
  "requested",
  "in_progress",
  "ready",
  "bill_draft",
];

export function isCustomOrderLinkedToSale(order: {
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  return order.saleId != null || order.replacementSaleId != null;
}

/**
 * Owner may edit draft field content only when the order is still a draft and not linked
 * to a bill, sale, or other dependent fulfilment path.
 */
export function canOwnerEditDraftCustomOrder(order: {
  status: string;
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  if (isCustomOrderLinkedToSale(order)) return false;
  return (DRAFT_CUSTOM_ORDER_STATUSES as readonly string[]).includes(order.status);
}

/** Owner may delete the same unlinked draft set; never deletes billed/completed history. */
export function canOwnerDeleteDraftCustomOrder(order: {
  status: string;
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  return canOwnerEditDraftCustomOrder(order);
}

/** Unlinked drafts eligible to attach to a new bill (search / reuse). */
export function isBillableOpenCustomOrder(order: {
  status: string;
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  if (isCustomOrderLinkedToSale(order)) return false;
  return (DRAFT_CUSTOM_ORDER_STATUSES as readonly string[]).includes(order.status);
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
  return (
    order.status === "ready"
    || order.status === "in_progress"
    || order.status === "bill_draft"
    || order.status === "requested"
  );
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

/**
 * Recover custom-order rebill state when a linked sale is voided.
 * - Original fulfilment void → fulfilment_review; keep sale_id history; never invent a replacement clear.
 * - Replacement bill void → fulfilment_review; clear replacement_sale_id so owner can approve again;
 *   keep original sale_id (voided original remains audit history). Never creates a new sale.
 */
export type CustomOrderVoidRecovery = {
  applies: boolean;
  nextStatus: "fulfilment_review";
  clearReplacementSaleId: boolean;
  preservedOriginalSaleId: number | null;
  voidedReplacementSaleId: number | null;
};

export function decideCustomOrderStateAfterSaleVoid(
  order: {
    status: string;
    saleId?: number | null;
    replacementSaleId?: number | null;
  },
  voidedSaleId: number,
): CustomOrderVoidRecovery | null {
  if (!Number.isFinite(voidedSaleId) || voidedSaleId <= 0) return null;
  const eligible = order.status === "fulfilled" || order.status === "ready_for_rebill";
  if (!eligible) return null;

  const originalId = order.saleId ?? null;
  const replacementId = order.replacementSaleId ?? null;
  const isReplacement = replacementId === voidedSaleId;
  const isOriginal = originalId === voidedSaleId;
  if (!isReplacement && !isOriginal) return null;

  if (isReplacement) {
    return {
      applies: true,
      nextStatus: "fulfilment_review",
      clearReplacementSaleId: true,
      preservedOriginalSaleId: originalId,
      voidedReplacementSaleId: voidedSaleId,
    };
  }

  return {
    applies: true,
    nextStatus: "fulfilment_review",
    clearReplacementSaleId: false,
    preservedOriginalSaleId: originalId,
    voidedReplacementSaleId: null,
  };
}

/** Owner may revoke approval before a replacement sale exists. */
export function canRevokeRebillApproval(order: {
  status: string;
  replacementSaleId?: number | null;
}): boolean {
  return order.status === "ready_for_rebill" && order.replacementSaleId == null;
}

/** Reject rebill while awaiting approval (stays in fulfilment_review with audit). */
export function canRejectRebill(order: {
  status: string;
  replacementSaleId?: number | null;
}): boolean {
  return order.status === "fulfilment_review" && order.replacementSaleId == null;
}

/** List/detail label helpers — voided fulfilment vs approved rebill. */
export function customOrderRebillDisplayStatus(order: {
  status: string;
  fulfilmentSaleVoided?: boolean;
  replacementSaleId?: number | null;
}): "sale_voided_awaiting_approval" | "ready_for_rebill" | "normal" {
  if (order.status === "ready_for_rebill" && order.replacementSaleId == null) {
    return "ready_for_rebill";
  }
  if (order.status === "fulfilment_review" || order.fulfilmentSaleVoided) {
    return "sale_voided_awaiting_approval";
  }
  return "normal";
}

/** Statuses eligible for explicit retrospective link (bill already exists). */
export function canRetrospectivelyLinkSale(order: {
  status: string;
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  if (order.saleId != null || order.replacementSaleId != null) return false;
  if (order.status === "cancelled" || order.status === "fulfilled") return false;
  if (order.status === "fulfilment_review" || order.status === "ready_for_rebill") return false;
  return (
    order.status === "requested"
    || order.status === "in_progress"
    || order.status === "ready"
    || order.status === "bill_draft"
  );
}

/**
 * Validate an explicit retrospective order↔sale link.
 * Requires exact saleId — never fuzzy-match on description/amount.
 * Multiple eligible custom orders may link to the same sale; the same order
 * cannot be linked twice (enforced via canRetrospectivelyLinkSale / UPDATE guards).
 */
export function validateRetrospectiveSaleLink(
  order: {
    id: number;
    customerId: number;
    status: string;
    saleId?: number | null;
    replacementSaleId?: number | null;
  },
  sale: {
    id: number;
    customerId: number;
    status?: string | null;
    voidedAt?: Date | string | null;
  },
): string | null {
  if (!canRetrospectivelyLinkSale(order)) {
    return "Custom order cannot be linked to an existing sale in its current status";
  }
  if (order.customerId !== sale.customerId) {
    return "Sale customer must match the custom order customer";
  }
  if (sale.status === "voided" || sale.voidedAt != null) {
    return "Cannot link a voided sale";
  }
  return null;
}

/**
 * Pure helper for UI/tests: classify candidate sales for a customer.
 * Never auto-picks when more than one candidate exists.
 */
export function classifySaleLinkCandidates(
  candidates: Array<{ id: number }>,
): { kind: "none" } | { kind: "unique"; saleId: number } | { kind: "ambiguous"; saleIds: number[] } {
  if (candidates.length === 0) return { kind: "none" };
  if (candidates.length === 1) return { kind: "unique", saleId: candidates[0].id };
  return { kind: "ambiguous", saleIds: candidates.map((c) => c.id) };
}
