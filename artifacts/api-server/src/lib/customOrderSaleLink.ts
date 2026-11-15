/**
 * Resolve which custom orders a sale should fulfil, and bind each to its line product.
 * Supports multiple customised items / orders on one bill.
 */

export function parsePositiveIntId(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : parseInt(String(raw), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export type CustomOrderLineMapping = {
  orderId: number;
  productId: number;
};

/**
 * Collect unique custom-order IDs from sale-level fields and per-line customOrderId.
 * Prefer {@link resolveCustomOrderFulfilmentMappings} for fulfilment — this helper
 * remains for callers that only need the ID set.
 */
export function collectCustomOrderIdsFromSaleRequest(input: {
  customOrderId?: unknown;
  customOrderIds?: unknown;
  items?: Array<{ customOrderId?: unknown; custom_order_id?: unknown }> | null;
}): { ids: number[]; error: string | null } {
  const resolved = resolveCustomOrderFulfilmentMappings(input);
  if (resolved.error) return { ids: [], error: resolved.error };
  return { ids: resolved.mappings.map((m) => m.orderId), error: null };
}

/**
 * Every custom order fulfilled by a sale must map to exactly one bill line with a product.
 *
 * Legacy (safe) case: a single sale-level `customOrderId` / one-element `customOrderIds`,
 * no per-line order IDs, and exactly one line item → that line's product is the mapping.
 * Sale-level IDs that are not on any line (outside that legacy case) are rejected.
 */
export function resolveCustomOrderFulfilmentMappings(input: {
  customOrderId?: unknown;
  customOrderIds?: unknown;
  items?: Array<{
    productId?: unknown;
    customOrderId?: unknown;
    custom_order_id?: unknown;
  }> | null;
}): { mappings: CustomOrderLineMapping[]; error: string | null } {
  const items = input.items ?? [];
  const lineProductByOrder = new Map<number, number>();

  for (const it of items) {
    const orderId = parsePositiveIntId(it.customOrderId ?? it.custom_order_id);
    if (orderId == null) continue;
    const pid = Number(it.productId);
    if (!Number.isFinite(pid) || pid <= 0) {
      return { mappings: [], error: "Custom order line is missing a valid product" };
    }
    if (lineProductByOrder.has(orderId)) {
      return {
        mappings: [],
        error: `Custom order #${orderId} is claimed by more than one bill line`,
      };
    }
    lineProductByOrder.set(orderId, pid);
  }

  const saleLevelIds: number[] = [];
  const seenSaleLevel = new Set<number>();
  const pushSaleLevel = (raw: unknown): string | null => {
    if (raw == null || raw === "") return null;
    const id = parsePositiveIntId(raw);
    if (id == null) return "Invalid custom order ID";
    if (seenSaleLevel.has(id)) return null;
    seenSaleLevel.add(id);
    saleLevelIds.push(id);
    return null;
  };

  if (Array.isArray(input.customOrderIds)) {
    for (const raw of input.customOrderIds) {
      const err = pushSaleLevel(raw);
      if (err) return { mappings: [], error: err };
    }
  } else if (input.customOrderIds != null && input.customOrderIds !== "") {
    return { mappings: [], error: "Invalid customOrderIds" };
  }

  const saleLevelErr = pushSaleLevel(input.customOrderId);
  if (saleLevelErr) return { mappings: [], error: saleLevelErr };

  for (const id of saleLevelIds) {
    if (lineProductByOrder.has(id)) continue;

    const legacySingle =
      saleLevelIds.length === 1
      && lineProductByOrder.size === 0
      && items.length === 1;
    if (legacySingle) {
      const pid = Number(items[0]?.productId);
      if (!Number.isFinite(pid) || pid <= 0) {
        return { mappings: [], error: "Custom order line is missing a valid product" };
      }
      lineProductByOrder.set(id, pid);
      continue;
    }

    return {
      mappings: [],
      error: `Custom order #${id} must be set on exactly one sale item`,
    };
  }

  const mappings: CustomOrderLineMapping[] = [];
  for (const [orderId, productId] of lineProductByOrder) {
    mappings.push({ orderId, productId });
  }
  return { mappings, error: null };
}

/** Product id for an order when exactly one line on the bill claims that order. */
export function productIdForCustomOrder(
  orderId: number,
  lineItems: Array<{
    productId?: number | null;
    customOrderId?: unknown;
    custom_order_id?: unknown;
  }>,
): number | null {
  const matched: number[] = [];
  for (const it of lineItems) {
    const lineOrderId = parsePositiveIntId(it.customOrderId ?? it.custom_order_id);
    if (lineOrderId !== orderId) continue;
    const pid = Number(it.productId);
    if (!Number.isFinite(pid) || pid <= 0) continue;
    matched.push(pid);
  }
  if (matched.length === 1) return matched[0]!;
  return null;
}

export type RetrospectiveSaleItemRow = {
  id: number;
  productId: number;
  customOrderId?: number | null;
};

/**
 * Pick the sale item a retrospective link-sale should bind to.
 * Multiple custom orders may share one sale; each must claim a distinct unlinked item.
 */
export function resolveRetrospectiveLinkSaleItem(args: {
  requestedSaleItemId?: number | null;
  requestedProductId?: number | null;
  orderProductId?: number | null;
  saleItems: RetrospectiveSaleItemRow[];
}): { saleItemId: number; productId: number } | { error: string } {
  const free = args.saleItems.filter((si) => si.customOrderId == null);

  if (args.requestedSaleItemId != null) {
    const item = args.saleItems.find((si) => si.id === args.requestedSaleItemId);
    if (!item) return { error: "Sale item not found on this sale" };
    if (item.customOrderId != null) {
      return { error: "Sale item is already linked to a custom order" };
    }
    if (args.orderProductId != null && args.orderProductId !== item.productId) {
      return { error: "Sale item product does not match the custom order product" };
    }
    if (args.requestedProductId != null && args.requestedProductId !== item.productId) {
      return { error: "Sale item product does not match the requested product" };
    }
    return { saleItemId: item.id, productId: item.productId };
  }

  const preferProduct = args.requestedProductId ?? args.orderProductId ?? null;
  if (preferProduct != null) {
    const matches = free.filter((si) => si.productId === preferProduct);
    if (matches.length === 0) {
      return { error: "No unlinked sale item matches the product" };
    }
    if (matches.length > 1) {
      return { error: "Multiple sale items match the product; provide saleItemId" };
    }
    return { saleItemId: matches[0]!.id, productId: matches[0]!.productId };
  }

  if (free.length === 0) {
    return { error: "No unlinked sale items available on this sale" };
  }
  if (free.length === 1) {
    return { saleItemId: free[0]!.id, productId: free[0]!.productId };
  }
  return { error: "saleItemId is required when the sale has multiple unlinked items" };
}

/**
 * Detect duplicate non-empty HUIDs within one bill payload.
 * Returns the duplicated normalized HUID, or null if all unique.
 */
export function findDuplicateHuidInBill(normalizedHuids: Array<string | null>): string | null {
  const seen = new Set<string>();
  for (const h of normalizedHuids) {
    if (h == null || h === "") continue;
    if (seen.has(h)) return h;
    seen.add(h);
  }
  return null;
}
