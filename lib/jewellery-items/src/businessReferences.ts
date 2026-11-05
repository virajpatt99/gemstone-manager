import type { JewelleryCategory } from "./index";

/** Display-only category letter (not stored in DB). */
const CATEGORY_LETTERS: Record<JewelleryCategory, string> = {
  ring: "R",
  chain: "C",
  pendant: "P",
  necklace: "N",
  earring: "E",
  bangle: "B",
  anklet: "A",
  nose: "N",
  arm: "A",
  waist: "W",
  other: "X",
};

function metalLetter(metalType: string | null | undefined): "G" | "S" | "X" {
  const m = String(metalType ?? "").toLowerCase();
  if (m === "gold") return "G";
  if (m === "silver") return "S";
  return "X";
}

function categoryLetter(jewelleryCategory?: JewelleryCategory | null, legacyCategory?: string | null): string {
  if (jewelleryCategory) return CATEGORY_LETTERS[jewelleryCategory] ?? "X";
  const raw = String(legacyCategory ?? "other").toLowerCase();
  if (raw in CATEGORY_LETTERS) return CATEGORY_LETTERS[raw as JewelleryCategory];
  return "X";
}

/**
 * Primary retail identifier: existing MLJ barcode (also QR payload). Never altered here.
 */
export function productBarcodeOrNull(barcode: string | null | undefined): string | null {
  const b = String(barcode ?? "").trim();
  return b.length ? b : null;
}

/**
 * Human-facing product reference for UI/exports.
 * Prefers persisted `display_code` (GR0001, GP0001, …); keeps MLJ barcode as secondary for scan/print.
 * Does not write to DB or change sequences.
 */
export function formatProductBusinessRef(input: {
  id: number;
  barcode?: string | null;
  displayCode?: string | null;
  itemTypeKey?: string | null;
  category?: string | null;
  jewelleryCategory?: JewelleryCategory | null;
  metalType?: string | null;
}): { primary: string; secondary?: string; kind: "barcode" | "display_code" | "category_code" | "system_id" } {
  const barcode = productBarcodeOrNull(input.barcode);
  const storedDisplay = String(input.displayCode ?? "").trim();
  if (storedDisplay) {
    return {
      primary: storedDisplay,
      kind: "display_code",
      secondary: barcode && barcode !== storedDisplay ? barcode : undefined,
    };
  }
  if (barcode) {
    return {
      primary: barcode,
      kind: "barcode",
    };
  }
  const seq = String(Math.max(0, input.id)).padStart(4, "0");
  const proposed = `${metalLetter(input.metalType)}${categoryLetter(input.jewelleryCategory, input.category)}${seq}`;
  return {
    primary: proposed,
    secondary: `System #${input.id}`,
    kind: "category_code",
  };
}

/** Material lot label for staff (purchase bill + material name preferred over raw id). */
export function formatMaterialLotBusinessRef(input: {
  id: number;
  lotCode?: string | null;
  materialName?: string | null;
  purchaseReference?: string | null;
}): { primary: string; secondary?: string } {
  const lotCode = String(input.lotCode ?? "").trim();
  if (lotCode) {
    const name = String(input.materialName ?? "").trim();
    if (name) return { primary: lotCode, secondary: `${name} · Lot #${input.id}` };
    return { primary: lotCode, secondary: `Lot #${input.id}` };
  }
  const name = String(input.materialName ?? "").trim();
  const bill = String(input.purchaseReference ?? "").trim();
  if (bill && name) return { primary: `${bill} · ${name}`, secondary: `Lot #${input.id}` };
  if (bill) return { primary: bill, secondary: `Lot #${input.id}` };
  if (name) return { primary: name, secondary: `Lot #${input.id}` };
  return { primary: `Material lot ${input.id}` };
}

/** Stock / material movement — prefer immutable reference column from ledger. */
export function formatMovementBusinessRef(input: {
  id: number;
  reference?: string | null;
  movementType?: string | null;
}): string {
  const ref = String(input.reference ?? "").trim();
  if (ref) return ref;
  const type = String(input.movementType ?? "movement").replace(/_/g, "-");
  return `${type}-${input.id}`;
}

export function formatPurchaseBusinessRef(input: {
  id: number;
  purchaseNumber?: string | null;
  billNumber?: string | null;
}): string {
  const purchaseNumber = String(input.purchaseNumber ?? "").trim();
  if (purchaseNumber) return purchaseNumber;
  const bill = String(input.billNumber ?? "").trim();
  // Never invent PUR-{database id}. Prefer supplier bill number; else empty pending label.
  return bill;
}

/**
 * @deprecated Do not use for customer-facing invoices. Invoice numbers are stored in
 * `sales.invoice_number` (MLJ-028…) and must never be invented from database IDs.
 * Kept only for parsing/compatibility tests of pre-remap id-derived labels.
 */
export function canonicalSaleInvoiceNo(saleId: number): string {
  return `MLJ-${String(Math.max(0, saleId)).padStart(3, "0")}`;
}

/** Legacy movement / historical_bills reference — keep generating for backward compatibility. */
export function legacySaleMovementRef(saleId: number): string {
  return `SALE-${String(Math.max(0, saleId)).padStart(6, "0")}`;
}

/**
 * Resolve SALE-###### / bare numeric id for stock/history links.
 * Stored invoice numbers (MLJ-028…) are not sale IDs — look up `sales.invoice_number` instead.
 */
export function parseSaleIdFromInvoiceRef(ref: string | null | undefined): number | null {
  const s = String(ref ?? "").trim();
  if (!s) return null;
  // SALE-###### always encodes sales.id
  const salePrefixed = /^SALE-0*([0-9]+)$/i.exec(s);
  if (salePrefixed) {
    const id = Number.parseInt(salePrefixed[1], 10);
    return Number.isFinite(id) ? id : null;
  }
  // Bare numeric may be a sale id (navigation); not an invoice sequence.
  if (/^\d+$/.test(s)) {
    const id = Number.parseInt(s, 10);
    return Number.isFinite(id) ? id : null;
  }
  // MLJ-### is a stored invoice number after remapping — do not treat as sale id.
  return null;
}

/**
 * Customer-facing sale invoice label: stored `invoice_number` only.
 * Never invents `MLJ-{database id}` when the stored value is missing.
 */
export function formatSaleBusinessRef(input: {
  id: number;
  invoiceNo?: string | null;
  invoiceNumber?: string | null;
}): string {
  return String(input.invoiceNumber ?? input.invoiceNo ?? "").trim();
}
