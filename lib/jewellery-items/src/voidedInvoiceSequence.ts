/**
 * Rules for owner soft-delete of voided invoices: only the latest issued number
 * in a book may be removed from lists. Later numbers (voided or not) block deletion.
 */

import {
  normalizeInvoiceBook,
  purchaseCounterNamespace,
  saleInvoiceCounterNamespace,
  type InvoiceBook,
} from "./invoiceBook";

export function parseSaleInvoiceSequence(invoiceNumber: string | null | undefined): number | null {
  const m = String(invoiceNumber ?? "").trim().match(/^MLJ-0*(\d+)$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parsePurchaseInvoiceSequence(invoiceNumber: string | null | undefined): number | null {
  const m = String(invoiceNumber ?? "").trim().match(/^PUR-0*(\d+)$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export type VoidedDeleteSequenceDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason: "later_invoice_exists";
      message: string;
      sequence: number;
      blockingEvidence: string;
    };

const LATER_INVOICE_MESSAGE =
  "Cannot delete this voided invoice because a later invoice has already been issued in this bill book. The voided invoice must remain in the records to preserve invoice sequence.";

/**
 * Deletion is allowed only when no later sequence has been issued in the same book.
 * Uses both the authoritative counter last_value and any stored later invoice numbers.
 */
export function decideVoidedInvoiceDelete(opts: {
  sequence: number;
  /** business_ref_counters.last_value for this book namespace (locked). */
  counterLastValue: number;
  /** True if any row in the same book has a higher parsed sequence (incl. voided / soft-deleted). */
  hasLaterStoredInvoice: boolean;
  /** Optional max later sequence found (for diagnostics). */
  maxLaterStoredSequence?: number | null;
}): VoidedDeleteSequenceDecision {
  const seq = Math.floor(Number(opts.sequence));
  if (!Number.isFinite(seq) || seq < 1) {
    return {
      allowed: false,
      reason: "later_invoice_exists",
      message: LATER_INVOICE_MESSAGE,
      sequence: seq,
      blockingEvidence: "invalid_sequence",
    };
  }
  const counter = Math.max(0, Math.floor(Number(opts.counterLastValue) || 0));
  if (counter > seq) {
    return {
      allowed: false,
      reason: "later_invoice_exists",
      message: LATER_INVOICE_MESSAGE,
      sequence: seq,
      blockingEvidence: `counter_last_value=${counter}`,
    };
  }
  if (opts.hasLaterStoredInvoice) {
    return {
      allowed: false,
      reason: "later_invoice_exists",
      message: LATER_INVOICE_MESSAGE,
      sequence: seq,
      blockingEvidence:
        opts.maxLaterStoredSequence != null
          ? `later_stored_seq=${opts.maxLaterStoredSequence}`
          : "later_stored_invoice",
    };
  }
  return { allowed: true };
}

/** Counter namespace for a sales soft-delete sequence check. */
export function salesBookCounterNamespace(book: unknown): string | null {
  const b = normalizeInvoiceBook(book);
  if (!b) return null;
  return saleInvoiceCounterNamespace(b);
}

/** Counter namespace for a purchase soft-delete sequence check. */
export function purchaseBookCounterNamespace(book: unknown): string | null {
  const b = normalizeInvoiceBook(book);
  if (!b) return null;
  return purchaseCounterNamespace(b);
}

export function resolveSalesBookForSequenceCheck(
  invoiceBook: unknown,
): InvoiceBook | null {
  return normalizeInvoiceBook(invoiceBook);
}

export { LATER_INVOICE_MESSAGE };
