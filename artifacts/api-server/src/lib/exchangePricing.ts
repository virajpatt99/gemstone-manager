import { PRICING_FIXED_DESIGN_PRICE, PRICING_METAL_PLUS_MAKING } from "@workspace/jewellery-items";
import { normalizeMetalType, parseMoney } from "./exchangeHelpers";
import { assertSubmittedMoney, computeSaleLineItem, moneyMatches, roundMoney } from "./saleCalculation";

export const EXCHANGE_GST_RATE = 0.03;

export type ReturnedLineInput = {
  originalSaleItemId?: number | null;
  productId: number;
  metalType?: string;
  quantity?: number;
  weight?: string | null;
  exchangeValue?: number | string;
  eligibilityConfirmed?: boolean;
  eligibilityNotes?: string | null;
  notes?: string | null;
};

export type ReplacementLineInput = {
  productId?: number | null;
  metalType?: string;
  quantity?: number;
  weight?: string | null;
  purity?: string | null;
  description?: string | null;
  metalRate?: string | null;
  metalValue?: string | number | null;
  makingChargeType?: string | null;
  makingChargeValue?: string | null;
  makingChargeAmount?: string | number | null;
  taxableValue?: string | number | null;
  gstAmount?: string | number | null;
  lineTotal?: string | number | null;
  notes?: string | null;
  /** Set by the server from the product row. Client values are ignored until then. */
  pricingMode?: string | null;
  designPrice?: string | null;
};

export type ReplacementProductPricing = {
  pricingMode?: string | null;
  designPrice?: string | null;
  trackingMode?: string | null;
  deactivatedAt?: unknown;
  name?: string | null;
  variantColor?: string | null;
};

function parseRequiredMoney(raw: unknown, label: string, lineNum: number): number | string {
  if (raw == null || raw === "") return `${label} is required for replacement item ${lineNum}`;
  const n = parseFloat(String(raw));
  if (!Number.isFinite(n)) return `${label} is invalid for replacement item ${lineNum}`;
  return n;
}

export function validateReturnedLine(item: ReturnedLineInput, index: number): string | null {
  const lineNum = index + 1;
  if (!item.productId) return `Returned item ${lineNum}: productId is required`;

  const metal = String(item.metalType ?? "gold").toLowerCase();
  if (metal !== "gold" && metal !== "silver") {
    return `Returned item ${lineNum}: invalid metal type`;
  }

  const qty = parseInt(String(item.quantity ?? 1), 10);
  if (!Number.isFinite(qty) || qty < 1) {
    return `Returned item ${lineNum}: quantity must be at least 1`;
  }

  if (item.weight != null && item.weight !== "") {
    const weight = parseFloat(String(item.weight));
    if (!Number.isFinite(weight) || weight < 0) {
      return `Returned item ${lineNum}: weight is invalid`;
    }
  }

  const exchangeValue = parseRequiredMoney(item.exchangeValue, "exchangeValue", lineNum);
  if (typeof exchangeValue === "string") return exchangeValue;
  if (exchangeValue < 0) return `Returned item ${lineNum}: exchangeValue cannot be negative`;

  if (!item.eligibilityConfirmed) {
    return "Returned item eligibility must be confirmed";
  }

  return null;
}

export function validateReplacementLine(item: ReplacementLineInput, index: number): string | null {
  const lineNum = index + 1;

  const metalRaw = String(item.metalType ?? "gold").toLowerCase();
  if (metalRaw !== "gold" && metalRaw !== "silver") {
    return `Replacement item ${lineNum}: invalid metal type`;
  }
  normalizeMetalType(item.metalType);

  const qty = parseInt(String(item.quantity ?? 1), 10);
  if (!Number.isFinite(qty) || qty < 1) {
    return `Replacement item ${lineNum}: quantity must be at least 1`;
  }

  const weight = parseFloat(String(item.weight ?? ""));
  if (!Number.isFinite(weight) || weight <= 0) {
    return `Replacement item ${lineNum}: weight must be greater than zero`;
  }

  if (item.pricingMode === PRICING_FIXED_DESIGN_PRICE) {
    return validateFixedDesignReplacementLine(item, lineNum, qty, weight);
  }

  const metalRate = parseFloat(String(item.metalRate ?? ""));
  if (!Number.isFinite(metalRate) || metalRate <= 0) {
    return `Replacement item ${lineNum}: metal rate must be greater than zero`;
  }

  const makingChargeType = item.makingChargeType === "fixed" ? "fixed" : "percentage";
  const mcValue = parseFloat(String(item.makingChargeValue ?? 0));
  if (!Number.isFinite(mcValue) || mcValue < 0) {
    return `Replacement item ${lineNum}: invalid making charge value`;
  }

  const metalValueRaw = parseRequiredMoney(item.metalValue, "metalValue", lineNum);
  if (typeof metalValueRaw === "string") return metalValueRaw;
  const makingRaw = parseRequiredMoney(item.makingChargeAmount, "makingChargeAmount", lineNum);
  if (typeof makingRaw === "string") return makingRaw;
  const taxableRaw = parseRequiredMoney(item.taxableValue, "taxableValue", lineNum);
  if (typeof taxableRaw === "string") return taxableRaw;
  const gstRaw = parseRequiredMoney(item.gstAmount, "gstAmount", lineNum);
  if (typeof gstRaw === "string") return gstRaw;
  const lineTotalRaw = parseRequiredMoney(item.lineTotal, "lineTotal", lineNum);
  if (typeof lineTotalRaw === "string") return lineTotalRaw;

  const metalValue = roundMoney(metalValueRaw);
  const makingChargeAmount = roundMoney(makingRaw);
  const taxableValue = roundMoney(taxableRaw);
  const gstAmount = roundMoney(gstRaw);
  const lineTotal = roundMoney(lineTotalRaw);

  if (metalValue < 0) return `Replacement item ${lineNum}: metalValue cannot be negative`;
  if (makingChargeAmount < 0) return `Replacement item ${lineNum}: makingChargeAmount cannot be negative`;
  if (taxableValue < 0) return `Replacement item ${lineNum}: taxableValue cannot be negative`;
  if (gstAmount < 0) return `Replacement item ${lineNum}: GST cannot be negative`;
  if (lineTotal <= 0) return `Replacement item ${lineNum}: lineTotal must be greater than zero`;

  if (!moneyMatches(taxableValue, metalValue + makingChargeAmount)) {
    return `Replacement item ${lineNum}: taxableValue does not match metal value plus making charge`;
  }
  if (!moneyMatches(lineTotal, taxableValue + gstAmount)) {
    return `Replacement item ${lineNum}: lineTotal does not match taxable value plus GST`;
  }

  if (gstAmount > taxableValue) {
    return `Replacement item ${lineNum}: GST cannot exceed taxable value`;
  }

  if (makingChargeType === "percentage" && mcValue > 1000) {
    return `Replacement item ${lineNum}: making charge percentage is unreasonably high`;
  }

  return null;
}

function validateFixedDesignReplacementLine(
  item: ReplacementLineInput,
  lineNum: number,
  qty: number,
  weight: number,
): string | null {
  const computed = computeSaleLineItem({
    pcs: qty,
    netWeight: String(weight),
    productWeight: String(weight),
    pricingMode: PRICING_FIXED_DESIGN_PRICE,
    designPrice: item.designPrice,
  }, 0);
  if (!computed.valid || computed.designPrice == null) {
    return `Replacement item ${lineNum}: fixed design price is missing`;
  }

  const metalValueRaw = parseRequiredMoney(item.metalValue, "metalValue", lineNum);
  if (typeof metalValueRaw === "string") return metalValueRaw;
  const makingRaw = parseRequiredMoney(item.makingChargeAmount, "makingChargeAmount", lineNum);
  if (typeof makingRaw === "string") return makingRaw;
  const taxableRaw = parseRequiredMoney(item.taxableValue, "taxableValue", lineNum);
  if (typeof taxableRaw === "string") return taxableRaw;
  const gstRaw = parseRequiredMoney(item.gstAmount, "gstAmount", lineNum);
  if (typeof gstRaw === "string") return gstRaw;
  const lineTotalRaw = parseRequiredMoney(item.lineTotal, "lineTotal", lineNum);
  if (typeof lineTotalRaw === "string") return lineTotalRaw;

  if (!moneyMatches(metalValueRaw, 0)) {
    return `Replacement item ${lineNum}: metalValue does not match server calculation`;
  }
  if (!moneyMatches(makingRaw, 0)) {
    return `Replacement item ${lineNum}: makingChargeAmount does not match server calculation`;
  }
  if (!moneyMatches(taxableRaw, computed.taxableValue)) {
    return `Replacement item ${lineNum}: taxableValue does not match server calculation`;
  }
  if (!moneyMatches(gstRaw, computed.gstAmount)) {
    return `Replacement item ${lineNum}: gstAmount does not match server calculation`;
  }
  if (!moneyMatches(lineTotalRaw, computed.lineTotal)) {
    return `Replacement item ${lineNum}: lineTotal does not match server calculation`;
  }
  return null;
}

/**
 * Prices one replacement from the saved product. Fixed design prices come from
 * the database. Ordinary products keep the submitted metal-plus-making amounts.
 * A client pricing mode is never trusted: the product row decides the mode.
 */
export function applyProductPricingToReplacementLine(
  item: ReplacementLineInput,
  product: ReplacementProductPricing | null,
  index: number,
): { line: ReplacementLineInput; error: string | null } {
  const lineNum = index + 1;
  if (product?.trackingMode === "design") {
    return { line: item, error: `Choose a colour of ${product.name ?? "this design"}` };
  }
  if (product?.deactivatedAt) {
    const inactiveLabel = product.variantColor
      ? `${product.name ?? "Colour"} · ${product.variantColor}`
      : (product.name ?? "This colour");
    return { line: item, error: `${inactiveLabel} is not available for new sales` };
  }

  const fixed = product?.pricingMode === PRICING_FIXED_DESIGN_PRICE;
  if (!fixed) {
    return {
      line: {
        ...item,
        pricingMode: PRICING_METAL_PLUS_MAKING,
        designPrice: null,
      },
      error: null,
    };
  }

  const computed = computeSaleLineItem({
    pcs: item.quantity,
    netWeight: item.weight != null ? String(item.weight) : null,
    productWeight: item.weight != null ? String(item.weight) : null,
    pricingMode: PRICING_FIXED_DESIGN_PRICE,
    designPrice: product?.designPrice,
  }, 0);
  if (!computed.valid || computed.designPrice == null) {
    return { line: item, error: `Replacement item ${lineNum}: fixed design price is missing` };
  }

  const mismatch = [
    assertSubmittedMoney(`Replacement item ${lineNum} metalValue`, item.metalValue, 0),
    assertSubmittedMoney(`Replacement item ${lineNum} makingChargeAmount`, item.makingChargeAmount, 0),
    assertSubmittedMoney(`Replacement item ${lineNum} taxableValue`, item.taxableValue, computed.taxableValue),
    assertSubmittedMoney(`Replacement item ${lineNum} gstAmount`, item.gstAmount, computed.gstAmount),
    assertSubmittedMoney(`Replacement item ${lineNum} lineTotal`, item.lineTotal, computed.lineTotal),
  ].find((msg) => msg);
  if (mismatch) return { line: item, error: mismatch };

  return {
    line: {
      ...item,
      pricingMode: PRICING_FIXED_DESIGN_PRICE,
      designPrice: computed.designPrice.toFixed(2),
      metalValue: computed.metalValue.toFixed(2),
      makingChargeType: "fixed",
      makingChargeValue: null,
      makingChargeAmount: computed.makingChargeAmount.toFixed(2),
      taxableValue: computed.taxableValue.toFixed(2),
      gstAmount: computed.gstAmount.toFixed(2),
      lineTotal: computed.lineTotal.toFixed(2),
    },
    error: null,
  };
}

export function sumReturnedExchangeValue(items: ReturnedLineInput[]): number {
  return roundMoney(items.reduce((sum, it) => sum + parseMoney(it.exchangeValue), 0));
}

export function sumReplacementLineTotal(items: ReplacementLineInput[]): number {
  return roundMoney(items.reduce((sum, it) => sum + parseMoney(it.lineTotal), 0));
}

export function validateExchangeFinancials(
  returnedItems: ReturnedLineInput[],
  replacementItems: ReplacementLineInput[],
  opts?: { originalValueUsed?: unknown; replacementValue?: unknown },
): string | null {
  for (let i = 0; i < returnedItems.length; i++) {
    const err = validateReturnedLine(returnedItems[i], i);
    if (err) return err;
  }
  for (let i = 0; i < replacementItems.length; i++) {
    const err = validateReplacementLine(replacementItems[i], i);
    if (err) return err;
  }

  const serverOriginal = sumReturnedExchangeValue(returnedItems);
  const serverReplacement = sumReplacementLineTotal(replacementItems);

  if (serverOriginal <= 0) return "Original exchange value must be greater than zero";
  if (serverReplacement <= 0) return "Replacement value must be greater than zero";

  if (opts?.originalValueUsed != null && opts.originalValueUsed !== "") {
    const err = assertSubmittedMoney("originalValueUsed", opts.originalValueUsed, serverOriginal);
    if (err) return err;
  }

  if (opts?.replacementValue != null && opts.replacementValue !== "") {
    const err = assertSubmittedMoney("replacementValue", opts.replacementValue, serverReplacement);
    if (err) return err;
  }

  return null;
}

export function validateStoredExchangeTotals(
  storedOriginal: unknown,
  storedReplacement: unknown,
  returnedItems: ReturnedLineInput[],
  replacementItems: ReplacementLineInput[],
): string | null {
  const serverOriginal = sumReturnedExchangeValue(returnedItems);
  const serverReplacement = sumReplacementLineTotal(replacementItems);

  const originalErr = assertSubmittedMoney("originalValueUsed", storedOriginal, serverOriginal);
  if (originalErr) return originalErr;

  const replacementErr = assertSubmittedMoney("replacementValue", storedReplacement, serverReplacement);
  if (replacementErr) return replacementErr;

  return null;
}
