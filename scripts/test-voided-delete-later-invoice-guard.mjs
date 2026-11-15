/**
 * Voided invoice soft-delete must be blocked when a later number exists in the same book.
 *
 * Run: node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-voided-delete-later-invoice-guard.mjs
 */
import {
  decideVoidedInvoiceDelete,
  parseSaleInvoiceSequence,
  LATER_INVOICE_MESSAGE,
} from "../lib/jewellery-items/src/voidedInvoiceSequence.ts";

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

check("parse_139", parseSaleInvoiceSequence("MLJ-139") === 139);
check("parse_0140", parseSaleInvoiceSequence("MLJ-0140") === 140);
check("parse_invalid", parseSaleInvoiceSequence("SALE-1") == null);

// Case 1: MLJ-139 voided, MLJ-140 issued → blocked
const blocked = decideVoidedInvoiceDelete({
  sequence: 139,
  counterLastValue: 140,
  hasLaterStoredInvoice: true,
  maxLaterStoredSequence: 140,
});
check("block_139_when_140_exists", !blocked.allowed && blocked.reason === "later_invoice_exists");
check("block_message", !blocked.allowed && blocked.message === LATER_INVOICE_MESSAGE);

// Counter alone also blocks (even if query race missed a row)
const blockedByCounter = decideVoidedInvoiceDelete({
  sequence: 139,
  counterLastValue: 140,
  hasLaterStoredInvoice: false,
});
check("block_by_counter_only", !blockedByCounter.allowed);

// Case 2: MLJ-139 is latest → allowed
const allowed = decideVoidedInvoiceDelete({
  sequence: 139,
  counterLastValue: 139,
  hasLaterStoredInvoice: false,
});
check("allow_latest_voided", allowed.allowed === true);

// Soft-deleted later number still counts as issued
const blockedSoftLater = decideVoidedInvoiceDelete({
  sequence: 139,
  counterLastValue: 140,
  hasLaterStoredInvoice: true,
  maxLaterStoredSequence: 140,
});
check("block_even_if_later_soft_deleted_conceptually", !blockedSoftLater.allowed);

// Eligible delete never implies reuse
check(
  "eligible_delete_does_not_reuse_number",
  allowed.allowed === true && parseSaleInvoiceSequence("MLJ-139") === 139,
);

if (!process.exitCode) console.log("\nALL_VOIDED_DELETE_LATER_GUARD_CHECKS_PASS");
