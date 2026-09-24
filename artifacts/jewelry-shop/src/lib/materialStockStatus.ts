export function materialLotStatusLabel(status: string, t: (k: string) => string): string {
  if (status === "partially_consumed") return t("statusPartiallyConsumed");
  if (status === "processed") return t("statusProcessed");
  if (status === "consumed") return t("statusConsumed");
  if (status === "cancelled") return t("statusCancelled");
  return t("statusAvailable");
}

export function lotOriginLabel(origin: string | null | undefined, t: (k: string) => string): string {
  if (origin === "refinement") return t("lotOriginRefined");
  if (origin === "opening") return t("lotOriginOpening");
  return t("lotOriginPurchase");
}

export function canRefineMaterialLot(status: string, lotOrigin?: string | null): boolean {
  if (lotOrigin === "refinement") return false;
  return status === "available" || status === "partially_consumed";
}

export function canCreateFinishedProductFromLot(
  status: string,
  remainingWeight: number,
  lotOrigin?: string | null,
): boolean {
  if (remainingWeight <= 0) return false;
  if (lotOrigin === "refinement") {
    return status === "available" || status === "partially_consumed";
  }
  return status === "available" || status === "partially_consumed" || status === "processed";
}

export function canCreateFinishedProductFromRefinement(
  resultingProductId: number | null | undefined,
  isLegacy?: boolean,
): boolean {
  if (isLegacy) return !resultingProductId;
  return true;
}
