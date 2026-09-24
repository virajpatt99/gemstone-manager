import { lotStatusFromRemaining, parseWeight3, roundWeight3 } from "./weightMath";

export type LotOrigin = "purchase" | "refinement" | "opening";

export function isPurchaseOriginLot(origin: string | null | undefined): boolean {
  return origin === "purchase" || origin == null || origin === "";
}

export function isRefinableLotOrigin(origin: string | null | undefined): boolean {
  return origin === "purchase" || origin === "opening";
}

export function isConsumableLotOrigin(origin: string | null | undefined): boolean {
  return origin === "purchase" || origin === "opening" || origin === "refinement";
}

export function canRefineLotStatus(status: string): boolean {
  return status === "available" || status === "partially_consumed";
}

export function canConsumeLotStatus(status: string): boolean {
  return status === "available" || status === "partially_consumed" || status === "processed";
}

export function readLotRemaining(lot: {
  remaining_net_weight?: unknown;
  remainingNetWeight?: unknown;
  net_weight?: unknown;
  netWeight?: unknown;
}): number {
  const remaining = parseWeight3(lot.remaining_net_weight ?? lot.remainingNetWeight);
  if (remaining != null) return remaining;
  return parseWeight3(lot.net_weight ?? lot.netWeight) ?? 0;
}

export function readLotOriginal(lot: {
  original_net_weight?: unknown;
  originalNetWeight?: unknown;
  net_weight?: unknown;
  netWeight?: unknown;
}): number {
  const original = parseWeight3(lot.original_net_weight ?? lot.originalNetWeight);
  if (original != null) return original;
  return parseWeight3(lot.net_weight ?? lot.netWeight) ?? 0;
}

export function deductLotWeight(remaining: number, original: number, deduct: number): {
  remaining: number;
  status: "available" | "partially_consumed" | "consumed";
} {
  const nextRemaining = roundWeight3(remaining - deduct);
  if (nextRemaining < 0) {
    throw new Error("INSUFFICIENT_MATERIAL");
  }
  return {
    remaining: nextRemaining,
    status: lotStatusFromRemaining(nextRemaining, original),
  };
}
