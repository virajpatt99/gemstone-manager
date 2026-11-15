/**
 * Session-scoped unfinished New Sale draft recovery.
 * Survives in-app navigation and refresh; clears on successful submit, explicit
 * discard, logout, or full browser/session end (sessionStorage).
 * Does not reserve invoice numbers.
 */

export const SALE_BILL_DRAFT_TYPE = "sale" as const;

export type SaleBillDraftLine = {
  key: string;
  product: unknown;
  pcs: string;
  netWeight: string;
  grossWeight: string;
  metalRate: string;
  makingChargeType: "fixed" | "percentage";
  makingChargeValue: string;
  displayNameOverride: string;
  huid: string;
  photoUrl: string | null;
  customOrderId?: number;
};

export type SaleBillDraftPayload = {
  v: 1;
  type: typeof SALE_BILL_DRAFT_TYPE;
  userId: number;
  savedAt: string;
  fulfilmentOrderId: number | null;
  selectedCustomer: unknown | null;
  customerGstin: string;
  customerSearch: string;
  lineItems: SaleBillDraftLine[];
  paymentMethod: string;
  advancePaid: string;
  saleDate: string;
  notes: string;
  soldBy: number | null;
  soldByName: string;
  billPhotoUrl: string | null;
  billPhotoPreview: string | null;
  customOrderBanner: string | null;
  customOrderLockCustomer: boolean;
  selectedExistingOrderLabel: string | null;
  sheetCreatedOrderIds: number[];
  itemKeyCounter: number;
};

function storageKey(userId: number, type: string = SALE_BILL_DRAFT_TYPE): string {
  return `mlj-bill-draft:u${userId}:${type}`;
}

export function saleBillDraftStorageKey(userId: number, type: string = SALE_BILL_DRAFT_TYPE): string {
  return storageKey(userId, type);
}

export function clearSaleBillDraft(userId: number | null | undefined, type: string = SALE_BILL_DRAFT_TYPE): void {
  if (userId == null || !Number.isFinite(userId) || userId <= 0) return;
  try {
    sessionStorage.removeItem(storageKey(userId, type));
  } catch {
    /* ignore quota / private mode */
  }
}

/** Clear all known bill-draft keys for this browser tab session (logout). */
export function clearAllSaleBillDraftsForUser(userId: number | null | undefined): void {
  clearSaleBillDraft(userId, SALE_BILL_DRAFT_TYPE);
}

export function loadSaleBillDraft(
  userId: number | null | undefined,
  type: string = SALE_BILL_DRAFT_TYPE,
): SaleBillDraftPayload | null {
  if (userId == null || !Number.isFinite(userId) || userId <= 0) return null;
  try {
    const raw = sessionStorage.getItem(storageKey(userId, type));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaleBillDraftPayload;
    if (!parsed || parsed.v !== 1 || parsed.type !== type) return null;
    if (Number(parsed.userId) !== Number(userId)) return null;
    if (!Array.isArray(parsed.lineItems)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSaleBillDraft(payload: SaleBillDraftPayload): boolean {
  if (!payload?.userId || payload.userId <= 0) return false;
  try {
    sessionStorage.setItem(storageKey(payload.userId, payload.type), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/** True when the draft has recoverable bill content (not an empty shell). */
export function saleBillDraftHasContent(draft: SaleBillDraftPayload | null | undefined): boolean {
  if (!draft) return false;
  if (Array.isArray(draft.lineItems) && draft.lineItems.length > 0) return true;
  if (draft.selectedCustomer != null) return true;
  if (String(draft.notes ?? "").trim()) return true;
  if (String(draft.advancePaid ?? "").trim()) return true;
  if (draft.billPhotoUrl) return true;
  if (draft.fulfilmentOrderId != null) return true;
  return false;
}
