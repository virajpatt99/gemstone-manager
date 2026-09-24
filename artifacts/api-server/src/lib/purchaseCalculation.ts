/** Mirrors jewelry-shop purchases/new.tsx pricing rules. */

import {
  assertSubmittedMoney,
  moneyMatches,
  parseNonNegWeight,
  roundMoney,
} from "./saleCalculation";

export type PurchaseIntakeType = "material" | "melt" | "finished" | "restock";

export type PurchaseLineInput = {
  intakeType: PurchaseIntakeType;
  pcs?: number | string;
  netWeight?: string | number | null;
  grossWeight?: string | number | null;
  metalRate?: string | number | null;
  makingChargeType?: string;
  makingChargeValue?: string | number | null;
  gstPercent?: string | number | null;
};

export type ComputedPurchaseLine = {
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

function purchaseGstRate(intake: PurchaseIntakeType, gstPercent: unknown): number {
  if (intake === "material" || intake === "melt") return 0;
  return Math.max(0, parseFloat(String(gstPercent ?? 0)) || 0) / 100;
}

export function computePurchaseLineItem(input: PurchaseLineInput): ComputedPurchaseLine {
  const intake = input.intakeType;
  const pcs = Math.max(1, parseInt(String(input.pcs ?? 1), 10) || 1);
  const net = parseNonNegWeight(input.netWeight ?? undefined);
  let gross = parseNonNegWeight(input.grossWeight ?? undefined, net);
  if (gross <= 0) gross = net;
  const rate = parseFloat(String(input.metalRate ?? 0)) || 0;

  if (net <= 0 || rate <= 0) {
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

  const metalValue = rate * net * pcs;
  const adjVal = Math.max(0, parseFloat(String(input.makingChargeValue ?? 0)) || 0);
  const isMaterialLike = intake === "material" || intake === "melt";
  const making = isMaterialLike
    ? adjVal
    : input.makingChargeType === "fixed"
      ? adjVal * pcs
      : (metalValue * adjVal) / 100;
  const taxable = metalValue + making;
  const gst = taxable * purchaseGstRate(intake, input.gstPercent);
  const lineTotal = taxable + gst;

  return {
    pcs,
    netWeight: net,
    grossWeight: gross,
    metalValue: roundMoney(metalValue),
    makingChargeAmount: roundMoney(making),
    taxableValue: roundMoney(taxable),
    gstAmount: roundMoney(gst),
    lineTotal: roundMoney(lineTotal),
    valid: true,
  };
}

export function computePurchaseTotals(lines: ComputedPurchaseLine[]) {
  const serverTotal = roundMoney(lines.reduce((a, c) => a + c.lineTotal, 0));
  const serverGst = roundMoney(lines.reduce((a, c) => a + c.gstAmount, 0));
  return { serverTotal, serverGst };
}

export { assertSubmittedMoney, moneyMatches, roundMoney };
