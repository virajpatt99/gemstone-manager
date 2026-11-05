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
 * Planned rules (not executed here without flags):
 *   Gold sales (ordered by sale_date, id): MLJ-028, MLJ-029, MLJ-030 → seed MLJ:GOLD = 30
 *   Silver sales: leave invoice_number NULL; seed MLJ:SILVER = 42 → next MLJ-043
 *   Gold purchase PUR-001 → PUR-009 (+ lot/movement cascade) → seed PUR:GOLD = 9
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
console.log("  - Leave existing application silver sale invoice_number NULL (do not assign MLJ-042)");
console.log(`  - seed MLJ:SILVER last_value = ${SALE_SILVER_COUNTER_FLOOR} (next ${formatSaleInvoice(SALE_SILVER_COUNTER_FLOOR + 1)})`);
console.log("\nGold Purchases:");
console.log(`  - Remap internal purchase_number PUR-001 → ${formatPurchaseNumber(PURCHASE_GOLD_COUNTER_FLOOR)}`);
console.log("  - Cascade lot_code / movement reference / LOT: counter namespace (supervised)");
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
