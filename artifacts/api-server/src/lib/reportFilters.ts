import { customRangeLocal, type DateRange } from "./reportStats";

export type InventoryReportFilters = {
  from?: string;
  to?: string;
  metal?: string;
  purity?: string;
  status?: string;
  movementType?: string;
  intakeType?: string;
  search?: string;
  inStock?: boolean;
};

export function parseReportRange(from?: string, to?: string): DateRange | null {
  if (from && to) return customRangeLocal(from, to);
  return null;
}

export function parseOptionalBool(raw: unknown): boolean | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const s = String(raw).toLowerCase();
  if (s === "true" || s === "1" || s === "yes") return true;
  if (s === "false" || s === "0" || s === "no") return false;
  return undefined;
}

export function filtersFromQuery(q: Record<string, string | undefined>): InventoryReportFilters {
  return {
    from: q.from?.trim() || undefined,
    to: q.to?.trim() || undefined,
    metal: q.metal?.trim() || q.metalType?.trim() || undefined,
    purity: q.purity?.trim() || undefined,
    status: q.status?.trim() || undefined,
    movementType: q.movementType?.trim() || undefined,
    intakeType: q.intakeType?.trim() || undefined,
    search: q.search?.trim() || q.q?.trim() || undefined,
    inStock: parseOptionalBool(q.inStock),
  };
}

