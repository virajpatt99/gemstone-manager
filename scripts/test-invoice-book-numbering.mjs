/**
 * Phase 1 Gold/Silver invoice books — unit checks (no DB).
 * Run:
 *   node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-invoice-book-numbering.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SALE_GOLD_COUNTER_FLOOR,
  SALE_SILVER_COUNTER_FLOOR,
  PURCHASE_GOLD_COUNTER_FLOOR,
  PURCHASE_SILVER_COUNTER_FLOOR,
  SALE_INVOICE_NAMESPACE_GOLD,
  SALE_INVOICE_NAMESPACE_SILVER,
  PURCHASE_NAMESPACE_GOLD,
  PURCHASE_NAMESPACE_SILVER,
  formatSaleInvoice,
  formatPurchaseNumber,
  startupBookCounterSeed,
  startupBookCounterSeedWithLegacy,
  nextSaleInvoiceSequenceAfterSeed,
} from "./lib/invoice-numbering-policy.mjs";
import {
  resolveInvoiceBook,
  classifyUniformMetal,
  formatBookAwareReference,
  saleInvoiceCounterNamespace,
  purchaseCounterNamespace,
  allocatedNumberBlockedByExistingBooks,
  allocateSaleInvoiceNumber,
  allocatePurchaseNumber,
  createInMemoryBusinessRefCounterAdapter,
} from "./lib/invoice-book.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const schema = readFileSync(
  path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"),
  "utf8",
);
const invoiceBookTs = readFileSync(
  path.join(root, "lib/jewellery-items/src/invoiceBook.ts"),
  "utf8",
);
const invoiceBookMjs = readFileSync(path.join(root, "scripts/lib/invoice-book.mjs"), "utf8");

check("step175_mlj_gold", schema.includes("'MLJ:GOLD'") && schema.includes("step_175"));
check("step176_mlj_silver", schema.includes("'MLJ:SILVER'") && schema.includes("step_176"));
check("step177_pur_gold", schema.includes("'PUR:GOLD'") && schema.includes("step_177"));
check("step178_pur_silver", schema.includes("'PUR:SILVER'") && schema.includes("step_178"));
check(
  "legacy_null_book_unique_sales",
  schema.includes("sales_invoice_number_legacy_null_book_unique"),
);
check(
  "legacy_null_book_unique_purchases",
  schema.includes("purchases_purchase_number_legacy_null_book_unique"),
);
check("check_sales_invoice_book", schema.includes("sales_invoice_book_check"));
check("check_purchases_purchase_book", schema.includes("purchases_purchase_book_check"));
check(
  "seeds_include_legacy_null_max",
  schema.includes("(invoice_book IS NULL OR TRIM(invoice_book) = '')")
    && schema.includes("(purchase_book IS NULL OR TRIM(purchase_book) = '')"),
);
check(
  "composite_sales_unique",
  schema.includes("sales_invoice_book_number_unique")
    && schema.includes("DROP INDEX IF EXISTS sales_invoice_number_unique"),
);
check("mjs_is_reexport_only", invoiceBookMjs.includes("from \"../../lib/jewellery-items/src/invoiceBook.ts\"")
  && !invoiceBookMjs.includes("function resolveInvoiceBook"));
check("ts_has_legacy_seed_helper", invoiceBookTs.includes("startupBookCounterSeedWithLegacy"));

const goldSaleSeed = startupBookCounterSeed({ floor: SALE_GOLD_COUNTER_FLOOR });
check("gold_sale_next_031", formatSaleInvoice(nextSaleInvoiceSequenceAfterSeed(goldSaleSeed)) === "MLJ-031");
check(
  "silver_sale_next_010",
  formatSaleInvoice(nextSaleInvoiceSequenceAfterSeed(startupBookCounterSeed({ floor: SALE_SILVER_COUNTER_FLOOR }))) === "MLJ-010",
);
check(
  "gold_pur_next_044",
  formatPurchaseNumber(nextSaleInvoiceSequenceAfterSeed(PURCHASE_GOLD_COUNTER_FLOOR)) === "PUR-044",
);
check(
  "silver_pur_next_002",
  formatPurchaseNumber(nextSaleInvoiceSequenceAfterSeed(PURCHASE_SILVER_COUNTER_FLOOR)) === "PUR-002",
);
check(
  "authoritative_floors",
  SALE_GOLD_COUNTER_FLOOR === 30
    && SALE_SILVER_COUNTER_FLOOR === 9
    && PURCHASE_GOLD_COUNTER_FLOOR === 43
    && PURCHASE_SILVER_COUNTER_FLOOR === 1,
);

// Legacy NULL-book PUR-001 raises seed so new books do not reuse 001
const withLegacyPur = startupBookCounterSeedWithLegacy({
  floor: PURCHASE_SILVER_COUNTER_FLOOR,
  maxBookSequence: 0,
  maxLegacyNullBookSequence: 1,
});
check("legacy_pur001_raises_silver_seed", withLegacyPur === 1);
check(
  "legacy_pur001_next_still_002",
  formatPurchaseNumber(nextSaleInvoiceSequenceAfterSeed(withLegacyPur)) === "PUR-002",
);
const goldWithLegacy31 = startupBookCounterSeedWithLegacy({
  floor: SALE_GOLD_COUNTER_FLOOR,
  maxBookSequence: 0,
  maxLegacyNullBookSequence: 31,
});
check("legacy_mlj031_raises_gold_above_floor", goldWithLegacy31 === 31);
check(
  "legacy_mlj031_next_032",
  formatSaleInvoice(nextSaleInvoiceSequenceAfterSeed(goldWithLegacy31)) === "MLJ-032",
);

check(
  "block_null_book_collision",
  allocatedNumberBlockedByExistingBooks("gold", [null]) === true,
);
check(
  "block_same_book_collision",
  allocatedNumberBlockedByExistingBooks("gold", ["gold"]) === true,
);
check(
  "allow_other_book_same_number",
  allocatedNumberBlockedByExistingBooks("gold", ["silver"]) === false,
);

check("mixed_rejected", classifyUniformMetal(["gold", "silver"]).ok === false);
const mixed = resolveInvoiceBook({ explicitBook: "gold", lineMetals: ["gold", "silver"] });
check("resolve_mixed", mixed.ok === false && mixed.code === "MIXED_METAL_INVOICE_BOOK");

const adapter = createInMemoryBusinessRefCounterAdapter({
  [SALE_INVOICE_NAMESPACE_GOLD]: SALE_GOLD_COUNTER_FLOOR,
  [SALE_INVOICE_NAMESPACE_SILVER]: SALE_SILVER_COUNTER_FLOOR,
  [PURCHASE_NAMESPACE_GOLD]: PURCHASE_GOLD_COUNTER_FLOOR,
  [PURCHASE_NAMESPACE_SILVER]: PURCHASE_SILVER_COUNTER_FLOOR,
});
check("alloc_gold_031", (await allocateSaleInvoiceNumber(adapter, "gold")) === "MLJ-031");
check("alloc_silver_010", (await allocateSaleInvoiceNumber(adapter, "silver")) === "MLJ-010");
check("alloc_pur_gold_044", (await allocatePurchaseNumber(adapter, "gold")) === "PUR-044");
check("alloc_pur_silver_002", (await allocatePurchaseNumber(adapter, "silver")) === "PUR-002");
check("ns_sale_gold", saleInvoiceCounterNamespace("gold") === SALE_INVOICE_NAMESPACE_GOLD);
check("ns_pur_silver", purchaseCounterNamespace("silver") === PURCHASE_NAMESPACE_SILVER);
check(
  "ui_label",
  formatBookAwareReference("gold", "MLJ-031") === "Gold · MLJ-031",
);

const indexHtml = readFileSync(path.join(root, "artifacts/jewelry-shop/index.html"), "utf8");
const manifest = readFileSync(path.join(root, "artifacts/jewelry-shop/public/manifest.webmanifest"), "utf8");
check("logo_cache_bust", indexHtml.includes("favicon-32.png?v=") && manifest.includes("?v="));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll invoice book numbering checks passed");
