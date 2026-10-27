import { PRICING_FIXED_DESIGN_PRICE, PRICING_METAL_PLUS_MAKING } from "@workspace/jewellery-items";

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
  pricingMode?: string | null;
  designPrice?: string | number | null;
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
  pricingMode: typeof PRICING_METAL_PLUS_MAKING | typeof PRICING_FIXED_DESIGN_PRICE;
  /** Per-piece pre-GST price when pricingMode is fixed_design_price. */
  designPrice: number | null;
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

  const fixedDesign = input.pricingMode === PRICING_FIXED_DESIGN_PRICE;
  const invalidLine = {
    pcs,
    netWeight: net,
    grossWeight: gross,
    metalValue: 0,
    makingChargeAmount: 0,
    taxableValue: 0,
    gstAmount: 0,
    lineTotal: 0,
    valid: false,
    pricingMode: (fixedDesign ? PRICING_FIXED_DESIGN_PRICE : PRICING_METAL_PLUS_MAKING) as ComputedSaleLine["pricingMode"],
    designPrice: null,
  };
  if (net <= 0 || (!fixedDesign && metalRate <= 0)) {
    return invalidLine;
  }

  if (fixedDesign) {
    const unit = roundMoney(parseFloat(String(input.designPrice ?? "")));
    if (!Number.isFinite(unit) || unit <= 0) return invalidLine;
    const rawDesign = unit * pcs;
    const rawGst = rawDesign * SALE_LINE_GST_RATE;
    const rawLineTotal = rawDesign + rawGst;
    return {
      pcs,
      netWeight: net,
      grossWeight: gross,
      metalValue: 0,
      makingChargeAmount: 0,
      taxableValue: roundMoney(rawDesign),
      gstAmount: roundMoney(rawGst),
      lineTotal: roundMoney(rawLineTotal),
      valid: true,
      pricingMode: PRICING_FIXED_DESIGN_PRICE,
      designPrice: unit,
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
    pricingMode: PRICING_METAL_PLUS_MAKING,
    designPrice: null,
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
