import { roundMoney } from "./saleCalculation";
import { roundWeight3 } from "./weightMath";

const EXCHANGE_WEIGHT_TOLERANCE = 0.001;

export const EXCHANGE_WINDOW_DAYS = 7;

export function normalizeMetalType(raw: unknown): "gold" | "silver" {
  return String(raw ?? "gold").toLowerCase() === "silver" ? "silver" : "gold";
}

export function calendarDaysBetween(fromDate: string, toDate: string): number {
  const from = new Date(`${fromDate}T00:00:00`);
  const to = new Date(`${toDate}T00:00:00`);
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function isWithinExchangeWindow(saleDate: string, exchangeDate: string): boolean {
  return calendarDaysBetween(saleDate, exchangeDate) <= EXCHANGE_WINDOW_DAYS;
}

/** Initial suggestion only — all values remain editable before confirm. */
export function suggestReplacementLine(
  weight: number,
  metalRate: number,
  makingChargePercent = 20,
  quantity = 1,
) {
  const qty = Math.max(1, quantity);
  const metalValue = weight * metalRate * qty;
  const making = (metalValue * makingChargePercent) / 100;
  const taxable = metalValue + making;
  const gst = taxable * 0.03;
  const lineTotal = taxable + gst;
  return {
    metalValue: roundMoney(metalValue),
    makingChargeAmount: roundMoney(making),
    taxableValue: roundMoney(taxable),
    gstAmount: roundMoney(gst),
    lineTotal: roundMoney(lineTotal),
    makingChargeType: "percentage" as const,
    makingChargeValue: String(makingChargePercent),
  };
}

export function computeExchangeDifference(originalValue: number, replacementValue: number) {
  const original = roundMoney(originalValue);
  const replacement = roundMoney(replacementValue);
  const diff = roundMoney(Math.abs(replacement - original));
  if (replacement > original) {
    return {
      originalValueUsed: original,
      replacementValue: replacement,
      differenceAmount: diff,
      differenceDirection: "customer_due" as const,
      customerDueAmount: diff,
    };
  }
  if (replacement < original) {
    return {
      originalValueUsed: original,
      replacementValue: replacement,
      differenceAmount: diff,
      differenceDirection: "adjustment" as const,
      customerDueAmount: 0,
    };
  }
  return {
    originalValueUsed: original,
    replacementValue: replacement,
    differenceAmount: 0,
    differenceDirection: "even" as const,
    customerDueAmount: 0,
  };
}

export function parseMoney(raw: unknown, fallback = 0): number {
  const n = parseFloat(String(raw ?? ""));
  return Number.isFinite(n) ? roundMoney(n) : fallback;
}

export function isSaleVoided(row: {
  status?: string | null;
  voidedAt?: Date | string | null;
  voided_at?: unknown;
}): boolean {
  return row.status === "voided" || row.voidedAt != null || row.voided_at != null;
}

export interface SaleLineForExchange {
  id: number;
  productId: number;
  pcs: number;
}

export interface ReturnedLineForValidation {
  originalSaleItemId?: number | null;
  productId: number;
  quantity: number;
}

export interface PriorReturnedQuantities {
  bySaleItemId: Map<number, number>;
  byProductId: Map<number, number>;
}

/** Validates returned exchange lines against the original sale inside a confirm transaction. */
export function validateReturnedItemsAgainstSale(
  saleItems: SaleLineForExchange[],
  returnedItems: ReturnedLineForValidation[],
  priorReturned: PriorReturnedQuantities = { bySaleItemId: new Map(), byProductId: new Map() },
): string | null {
  if (saleItems.length === 0) {
    return "Original sale has no line items";
  }
  if (returnedItems.length === 0) {
    return "At least one returned item is required";
  }

  const saleItemById = new Map<number, SaleLineForExchange>();
  const soldByProduct = new Map<number, number>();
  for (const line of saleItems) {
    if (line.id > 0) {
      saleItemById.set(line.id, line);
    }
    const pcs = Math.max(1, line.pcs);
    soldByProduct.set(line.productId, (soldByProduct.get(line.productId) ?? 0) + pcs);
  }

  const returnBySaleItem = new Map<number, number>();
  const returnByProductOnly = new Map<number, number>();

  for (const it of returnedItems) {
    const qty = parseInt(String(it.quantity ?? 0), 10);
    if (!Number.isFinite(qty) || qty <= 0) {
      return "Returned quantity must be positive";
    }

    const productId = Number(it.productId);
    if (!Number.isFinite(productId) || productId <= 0) {
      return "Invalid returned product";
    }

    const rawSaleItemId = it.originalSaleItemId != null ? Number(it.originalSaleItemId) : null;
    const saleItemId = rawSaleItemId != null && rawSaleItemId > 0 ? rawSaleItemId : null;

    if (saleItemId != null) {
      const saleLine = saleItemById.get(saleItemId);
      if (!saleLine) {
        return "Returned item does not belong to the original sale";
      }
      if (saleLine.productId !== productId) {
        return "Returned product does not match the original sale line item";
      }
      returnBySaleItem.set(saleItemId, (returnBySaleItem.get(saleItemId) ?? 0) + qty);
    } else {
      if (!soldByProduct.has(productId)) {
        return "Returned product was not sold in the original sale";
      }
      returnByProductOnly.set(productId, (returnByProductOnly.get(productId) ?? 0) + qty);
    }
  }

  for (const [saleItemId, returnQty] of returnBySaleItem) {
    const saleLine = saleItemById.get(saleItemId)!;
    const soldQty = Math.max(1, saleLine.pcs);
    const priorQty = priorReturned.bySaleItemId.get(saleItemId) ?? 0;
    if (priorQty + returnQty > soldQty) {
      return "Returned quantity exceeds quantity sold on the original sale";
    }
  }

  for (const [productId, returnQty] of returnByProductOnly) {
    const soldQty = soldByProduct.get(productId) ?? 0;
    const priorQty = priorReturned.byProductId.get(productId) ?? 0;
    if (priorQty + returnQty > soldQty) {
      return "Returned quantity exceeds quantity sold on the original sale";
    }
  }

  return null;
}

export function weightsMatchForExchange(expected: number, submitted: number): boolean {
  return Math.abs(roundWeight3(expected) - roundWeight3(submitted)) <= EXCHANGE_WEIGHT_TOLERANCE;
}

function parseExchangeWeight(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  const n = parseFloat(String(raw));
  if (!Number.isFinite(n) || n < 0) return null;
  return roundWeight3(n);
}

export interface SaleLineWeightSnapshot {
  id: number;
  productId: number;
  netWeight: string | number | null;
}

export interface ReturnedWeightInput {
  originalSaleItemId?: number | null;
  productId: number;
  weight?: string | null;
}

export interface ReplacementWeightInput {
  productId?: number | null;
  weight?: string | null;
}

function expectedReturnedWeightPerPiece(
  item: ReturnedWeightInput,
  saleItems: SaleLineWeightSnapshot[],
  productWeights: Map<number, number>,
): number | null {
  const saleItemId =
    item.originalSaleItemId != null && Number(item.originalSaleItemId) > 0
      ? Number(item.originalSaleItemId)
      : null;

  if (saleItemId != null) {
    const line = saleItems.find((l) => l.id === saleItemId);
    if (line) {
      const fromLine = parseExchangeWeight(line.netWeight);
      if (fromLine != null) return fromLine;
    }
  }

  const lineByProduct = saleItems.find((l) => l.productId === item.productId);
  if (lineByProduct) {
    const fromLine = parseExchangeWeight(lineByProduct.netWeight);
    if (fromLine != null) return fromLine;
  }

  const fromProduct = productWeights.get(item.productId);
  return fromProduct ?? null;
}

/** Validates documentary exchange weights against the original sale line or catalog product. */
export function validateExchangeItemWeights(
  returnedItems: ReturnedWeightInput[],
  replacementItems: ReplacementWeightInput[],
  saleItems: SaleLineWeightSnapshot[],
  productWeights: Map<number, number>,
): string | null {
  for (let i = 0; i < returnedItems.length; i++) {
    const it = returnedItems[i];
    const expected = expectedReturnedWeightPerPiece(it, saleItems, productWeights);
    if (expected == null) continue;

    const submitted = parseExchangeWeight(it.weight);
    if (submitted == null) continue;

    if (!weightsMatchForExchange(expected, submitted)) {
      return `Returned item ${i + 1}: weight does not match the original sale line (${expected}g per piece)`;
    }
  }

  for (let i = 0; i < replacementItems.length; i++) {
    const it = replacementItems[i];
    const productId = it.productId != null ? Number(it.productId) : null;
    if (!productId || productId <= 0) continue;

    const expected = productWeights.get(productId);
    if (expected == null) continue;

    const submitted = parseExchangeWeight(it.weight);
    if (submitted == null) continue;

    if (!weightsMatchForExchange(expected, submitted)) {
      return `Replacement item ${i + 1}: weight does not match the selected product (${expected}g per piece)`;
    }
  }

  return null;
}

export function buildPriorReturnedQuantities(
  rows: Array<{ original_sale_item_id: number | null; product_id: number; quantity: number | string | null }>,
): PriorReturnedQuantities {
  const bySaleItemId = new Map<number, number>();
  const byProductId = new Map<number, number>();
  for (const row of rows) {
    const qty = Math.max(1, parseInt(String(row.quantity ?? 1), 10) || 1);
    const productId = Number(row.product_id);
    if (row.original_sale_item_id != null && Number(row.original_sale_item_id) > 0) {
      const id = Number(row.original_sale_item_id);
      bySaleItemId.set(id, (bySaleItemId.get(id) ?? 0) + qty);
    } else if (Number.isFinite(productId)) {
      byProductId.set(productId, (byProductId.get(productId) ?? 0) + qty);
    }
  }
  return { bySaleItemId, byProductId };
}
