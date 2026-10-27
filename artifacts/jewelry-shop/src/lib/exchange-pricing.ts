export const EXCHANGE_GST_RATE = 0.03;
export const DEFAULT_MAKING_CHARGE_PCT = 20;

export function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

export type CalculatedField =
  | "metalValue"
  | "makingChargeAmount"
  | "taxableValue"
  | "gstAmount"
  | "lineTotal";

export type PricingOverrides = Partial<Record<CalculatedField, boolean>>;

export type PricingInput = {
  weight: number;
  metalRate: number;
  quantity: number;
  makingChargeType: "fixed" | "percentage";
  makingChargeValue: number;
  overrides: PricingOverrides;
  current: Record<CalculatedField, number>;
  pricingMode?: string | null;
  designPrice?: number | null;
};

export function computeReplacementPricing(input: PricingInput): Record<CalculatedField, number> {
  const { weight, metalRate, quantity, makingChargeType, makingChargeValue, overrides, current } = input;

  const qty = Math.max(1, quantity);
  if (input.pricingMode === "fixed_design_price") {
    const unit = roundMoney(input.designPrice ?? 0);
    const taxableValue = roundMoney(unit * qty);
    const gstAmount = roundMoney(taxableValue * EXCHANGE_GST_RATE);
    return {
      metalValue: 0,
      makingChargeAmount: 0,
      taxableValue,
      gstAmount,
      lineTotal: roundMoney(taxableValue + gstAmount),
    };
  }
  const metalValue = overrides.metalValue
    ? roundMoney(current.metalValue)
    : roundMoney(weight * metalRate * qty);

  const makingChargeAmount = overrides.makingChargeAmount
    ? roundMoney(current.makingChargeAmount)
    : makingChargeType === "fixed"
      ? roundMoney(makingChargeValue * Math.max(1, quantity))
      : roundMoney((metalValue * makingChargeValue) / 100);

  const taxableValue = overrides.taxableValue
    ? roundMoney(current.taxableValue)
    : roundMoney(metalValue + makingChargeAmount);

  const gstAmount = overrides.gstAmount
    ? roundMoney(current.gstAmount)
    : roundMoney(taxableValue * EXCHANGE_GST_RATE);

  const lineTotal = overrides.lineTotal
    ? roundMoney(current.lineTotal)
    : roundMoney(taxableValue + gstAmount);

  return { metalValue, makingChargeAmount, taxableValue, gstAmount, lineTotal };
}

export const UPSTREAM_PRICING_FIELDS = [
  "weight",
  "metalRate",
  "makingChargeValue",
  "makingChargeType",
  "quantity",
] as const;

export type UpstreamField = (typeof UPSTREAM_PRICING_FIELDS)[number];

export function isUpstreamField(field: string): field is UpstreamField {
  return (UPSTREAM_PRICING_FIELDS as readonly string[]).includes(field);
}

