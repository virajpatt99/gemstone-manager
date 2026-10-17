/** Mirrors jewelry-shop sales/new.tsx pricing rules. */

export function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

export function parseNonNegWeight(raw: string | number | undefined | null, fallback = 0): number {
  if (raw == null || String(raw).trim() === "") return Math.max(0, fallback);
  const n = parseFloat(String(raw));
  if (Number.isNaN(n) || n < 0) return 0;
  return n;
}

export type SaleLineInput = {
  pcs?: number | string;
  netWeight?: string | null;
  grossWeight?: string | null;
  makingChargeType?: string;
  makingChargeValue?: string | number | null;
  productWeight?: string | null;
};

export type ComputedSaleLine = {
  pcs: number;
  netWeight: number;
  grossWeight: number;
  metalValue: number;
  makingChargeAmount: number;
  taxableValue: number;
  gstAmount: number;
  lineTotal: number;
  valid: boolean;
};

const MONEY_TOLERANCE = 0.011;

/** GST rate applied to jewellery sale lines (3%). Stored on sale_items.gst_rate as percent string "3". */
export const SALE_LINE_GST_RATE_PERCENT = 3;
export const SALE_LINE_GST_RATE = SALE_LINE_GST_RATE_PERCENT / 100;

/** Default HSN for new jewellery sale lines at create time (snapshotted; not invented on legacy reprints). */
export const SALE_LINE_DEFAULT_HSN = "7113";

export function computeSaleLineItem(input: SaleLineInput, metalRate: number): ComputedSaleLine {
  const pcs = Math.max(1, parseInt(String(input.pcs ?? 1), 10) || 1);
  const productNet = parseNonNegWeight(input.productWeight ?? undefined);
  let net =
    input.netWeight == null || String(input.netWeight).trim() === ""
      ? productNet
      : parseNonNegWeight(String(input.netWeight), productNet);
  let gross = parseNonNegWeight(input.grossWeight ?? undefined);
  if (gross <= 0) gross = net;
  if (net > gross && gross > 0) gross = net;

  if (net <= 0 || metalRate <= 0) {
    return {
      pcs,
      netWeight: net,
      grossWeight: gross,
      metalValue: 0,
      makingChargeAmount: 0,
      taxableValue: 0,
      gstAmount: 0,
      lineTotal: 0,
      valid: false,
    };
  }

  const metalValue = metalRate * net * pcs;
  const mcVal = Math.max(0, parseFloat(String(input.makingChargeValue ?? 0)) || 0);
  const making =
    input.makingChargeType === "fixed" ? mcVal * pcs : (metalValue * mcVal) / 100;
  const taxable = metalValue + making;
  const itemGst = taxable * SALE_LINE_GST_RATE;
  const lineTotal = taxable + itemGst;

  return {
    pcs,
    netWeight: net,
    grossWeight: gross,
    metalValue: roundMoney(metalValue),
    makingChargeAmount: roundMoney(making),
    taxableValue: roundMoney(taxable),
    gstAmount: roundMoney(itemGst),
    lineTotal: roundMoney(lineTotal),
    valid: true,
  };
}

export function moneyMatches(a: number, b: number): boolean {
  return Math.abs(roundMoney(a) - roundMoney(b)) < MONEY_TOLERANCE;
}

export function assertSubmittedMoney(
  label: string,
  submitted: unknown,
  computed: number,
): string | null {
  if (submitted == null || submitted === "") return null;
  const n = parseFloat(String(submitted));
  if (!Number.isFinite(n)) return `${label} is invalid`;
  if (!moneyMatches(n, computed)) return `${label} does not match server calculation`;
  return null;
}

export function derivePaymentState(totalAmount: number, advancePaid: number) {
  const total = roundMoney(totalAmount);
  const advance = roundMoney(Math.max(0, advancePaid));
  if (advance > total) {
    throw new Error("Advance payment cannot exceed total amount");
  }
  const remainingAmount = roundMoney(Math.max(0, total - advance));
  const status: "pending" | "partial" | "completed" =
    advance <= 0 ? "pending" : remainingAmount <= 0 ? "completed" : "partial";
  return { advancePaid: advance, remainingAmount, status };
}
