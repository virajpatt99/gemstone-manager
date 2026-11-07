/**
 * Authoritative voided-sale accounting filters (Drizzle).
 * Pure rules live in saleAccountingRules.ts.
 */
import { and, gt, inArray, isNull, type SQL } from "drizzle-orm";
import { salesTable } from "@workspace/db";
import {
  ACTIVE_VALID_SALE_STATUSES,
  COLLECTIBLE_RECEIVABLE_STATUSES,
} from "./saleAccountingRules";

export * from "./saleAccountingRules";


/**
 * Valid sales that count toward revenue / bill counts.
 * Excludes voided status and any row with voided_at set.
 */
export function activeValidSaleWhere(): SQL {
  return and(
    inArray(salesTable.status, [...ACTIVE_VALID_SALE_STATUSES]),
    isNull(salesTable.voidedAt),
  )!;
}

/**
 * Outstanding receivable / pending-payment eligibility.
 * pending|partial only, never when voided_at is set, and remaining_amount > 0.
 */
export function collectibleReceivableWhere(): SQL {
  return and(
    inArray(salesTable.status, [...COLLECTIBLE_RECEIVABLE_STATUSES]),
    isNull(salesTable.voidedAt),
    gt(salesTable.remainingAmount, "0"),
  )!;
}
