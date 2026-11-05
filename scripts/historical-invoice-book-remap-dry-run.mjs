/**
 * Supervised historical Gold/Silver invoice remapping — DRY RUN ONLY by default.
 *
 * NEVER runs during application startup.
 * Does NOT connect unless DATABASE_URL is set and --connect is passed.
 * Does NOT apply changes unless --apply is passed (and still requires --i-understand-production-risk).
 *
 * Phase 1: this script only documents/plans mappings. Prefer running without --connect
 * to print the planned assignment rules.
 *
 * Usage:
 *   node scripts/historical-invoice-book-remap-dry-run.mjs
 *   node scripts/historical-invoice-book-remap-dry-run.mjs --connect   # read-only classify if DATABASE_URL set
 *
 * Approved numbering state (documentation; this script does not apply DB changes):
 *   Gold sales: assigned through MLJ-030; seed MLJ:GOLD = 30 → next MLJ-031
 *   Silver sales: reserved through MLJ-009; seed MLJ:SILVER = 9 → next MLJ-010
 *   Gold purchase: purchase 443 PUR-0001 → PUR-043; seed PUR:GOLD = 43 → next PUR-044
 *   Silver purchases: seed PUR:SILVER = 1 → next PUR-002
 */
import {
  SALE_GOLD_COUNTER_FLOOR,
  SALE_SILVER_COUNTER_FLOOR,
  PURCHASE_GOLD_COUNTER_FLOOR,
  PURCHASE_SILVER_COUNTER_FLOOR,
  formatSaleInvoice,
  formatPurchaseNumber,
} from "./lib/invoice-numbering-policy.mjs";

const args = new Set(process.argv.slice(2));

console.log("=== Historical invoice book remap (dry-run scaffold) ===\n");
console.log("This tool does not run on startup and does not remap automatically.\n");
console.log("Planned Gold Sales assignments (operator must confirm order):");
for (let i = 0; i < 3; i++) {
  console.log(`  ${i + 1}. ${formatSaleInvoice(SALE_GOLD_COUNTER_FLOOR - 2 + i)}`);
}
console.log(`  → seed MLJ:GOLD last_value = ${SALE_GOLD_COUNTER_FLOOR} (next ${formatSaleInvoice(SALE_GOLD_COUNTER_FLOOR + 1)})`);
console.log("\nSilver Sales:");
console.log("  - Silver Sales numbering reserved through MLJ-009; next issue is MLJ-010");
console.log(`  - seed MLJ:SILVER last_value = ${SALE_SILVER_COUNTER_FLOOR} (next ${formatSaleInvoice(SALE_SILVER_COUNTER_FLOOR + 1)})`);
console.log("\nGold Purchases:");
console.log(`  - Purchase 443 assigned internal number ${formatPurchaseNumber(PURCHASE_GOLD_COUNTER_FLOOR)} (was PUR-0001); supplier bill unchanged`);
console.log("  - Lot / movement / LOT: counter cascade already applied in approved production correction");
console.log(`  - seed PUR:GOLD last_value = ${PURCHASE_GOLD_COUNTER_FLOOR} (next ${formatPurchaseNumber(PURCHASE_GOLD_COUNTER_FLOOR + 1)})`);
console.log("\nSilver Purchases:");
console.log(`  - seed PUR:SILVER last_value = ${PURCHASE_SILVER_COUNTER_FLOOR} (next ${formatPurchaseNumber(PURCHASE_SILVER_COUNTER_FLOOR + 1)})`);
console.log("\nPreserved: sale/purchase ids, payments, supplier bill_number, barcodes, void status.");

if (args.has("--apply")) {
  console.error("\nREFUSED: --apply is disabled in Phase 1. Historical remapping requires a later approved runbook.");
  process.exit(2);
}

if (args.has("--connect")) {
  console.error("\nREFUSED: --connect disabled in Phase 1 scaffold (no production DB access from this script).");
  process.exit(2);
}

console.log("\nDry-run scaffold complete. No database changes were made.");
