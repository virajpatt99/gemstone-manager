/**
 * Single source of truth: re-export production TypeScript invoiceBook + allocator.
 *
 * Run tests with:
 *   node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs <script>
 *
 * Do not duplicate business rules in this file.
 */
export {
  INVOICE_BOOKS,
  PURCHASE_GOLD_COUNTER_FLOOR,
  PURCHASE_NAMESPACE_GOLD,
  PURCHASE_NAMESPACE_SILVER,
  PURCHASE_SILVER_COUNTER_FLOOR,
  SALE_GOLD_COUNTER_FLOOR,
  SALE_INVOICE_NAMESPACE_GOLD,
  SALE_INVOICE_NAMESPACE_SILVER,
  SALE_SILVER_COUNTER_FLOOR,
  allocatedNumberBlockedByExistingBooks,
  classifyUniformMetal,
  formatBookAwareReference,
  formatInvoiceBookLabel,
  lineMetalForClassification,
  nextSequenceAfterSeed,
  normalizeInvoiceBook,
  normalizeLineMetal,
  purchaseCounterFloor,
  purchaseCounterNamespace,
  resolveInvoiceBook,
  saleInvoiceCounterFloor,
  saleInvoiceCounterNamespace,
  startupBookCounterSeed,
  startupBookCounterSeedWithLegacy,
} from "../../lib/jewellery-items/src/invoiceBook.ts";

export {
  allocatePurchaseNumber,
  allocateSaleInvoiceNumber,
  createInMemoryBusinessRefCounterAdapter,
} from "../../lib/jewellery-items/src/businessReferenceAllocator.ts";
