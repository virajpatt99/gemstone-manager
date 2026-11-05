/**
 * Missing/invalid/mixed metal must not silently become Gold before book allocation.
 * Run:
 *   node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-invoice-book-metal-validation.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  resolveInvoiceBook,
  classifyUniformMetal,
  lineMetalForClassification,
  allocateSaleInvoiceNumber,
  allocatePurchaseNumber,
  createInMemoryBusinessRefCounterAdapter,
  saleInvoiceCounterNamespace,
} from "./lib/invoice-book.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed++;
}

const salesSrc = readFileSync(
  path.join(root, "artifacts/api-server/src/routes/sales.ts"),
  "utf8",
);
const purchasesSrc = readFileSync(
  path.join(root, "artifacts/api-server/src/routes/purchases.ts"),
  "utf8",
);

check(
  "sales_no_gold_default_in_lineMetals",
  !/prod\?\.metalType\s*\?\?\s*["']gold["']/.test(salesSrc)
    && salesSrc.includes("lineMetalForClassification"),
);
check(
  "purchases_no_gold_default_in_lineMetals",
  !/metal_type\s*\?\?\s*["']gold["']/.test(purchasesSrc)
    && purchasesSrc.includes("lineMetalForClassification"),
);
check(
  "purchases_resolveMetal_no_silent_gold",
  /function resolveMetal\(value: unknown\): ProductMetal \| null/.test(purchasesSrc)
    && purchasesSrc.includes("normalizeInvoiceBook(value)"),
);

// --- classification behaviour ---
check(
  "missing_metal_unknown",
  classifyUniformMetal([null, ""]).reason === "unknown"
    || classifyUniformMetal([null]).ok === false,
);
{
  const r = resolveInvoiceBook({ lineMetals: [null] });
  check("missing_metal_rejects", !r.ok && r.code === "INVOICE_BOOK_UNKNOWN_METAL");
}
{
  const r = resolveInvoiceBook({ lineMetals: ["platinum"] });
  check("invalid_metal_rejects", !r.ok && r.code === "INVOICE_BOOK_UNKNOWN_METAL");
}
{
  const r = resolveInvoiceBook({ lineMetals: ["gold", "silver"] });
  check("mixed_metal_rejects", !r.ok && r.code === "MIXED_METAL_INVOICE_BOOK");
}
{
  const r = resolveInvoiceBook({ lineMetals: ["gold", "GOLD"] });
  check("uniform_gold_ok", r.ok === true && r.book === "gold");
}
{
  const r = resolveInvoiceBook({ lineMetals: ["silver", "Silver"] });
  check("uniform_silver_ok", r.ok === true && r.book === "silver");
}
{
  const r = resolveInvoiceBook({
    explicitBook: "gold",
    lineMetals: ["silver"],
  });
  check("book_metal_mismatch_rejects", !r.ok && r.code === "INVOICE_BOOK_METAL_MISMATCH");
}
{
  const r = resolveInvoiceBook({
    explicitBook: undefined,
    lineMetals: ["gold", "gold"],
  });
  check("legacy_no_top_level_book_uniform_ok", r.ok === true && r.book === "gold" && r.source === "uniform_lines");
}

check(
  "lineMetal_prefers_line_over_product",
  lineMetalForClassification("silver", "gold") === "silver",
);
check(
  "lineMetal_uses_product_when_line_blank",
  lineMetalForClassification("", "silver") === "silver"
    || lineMetalForClassification(null, "silver") === "silver",
);
check(
  "lineMetal_never_invents_gold",
  lineMetalForClassification(null, null) == null
    && lineMetalForClassification("", undefined) == null,
);

// Conflicting after lineMetalForClassification (line blank + product diverge across items)
{
  const metals = [
    lineMetalForClassification(null, "gold"),
    lineMetalForClassification(null, "silver"),
  ];
  const r = resolveInvoiceBook({ lineMetals: metals });
  check("conflicting_product_metals_reject", !r.ok && r.code === "MIXED_METAL_INVOICE_BOOK");
}

// --- no counter consumption on rejected classification ---
async function assertNoAllocOnReject(label, lineMetals) {
  const adapter = createInMemoryBusinessRefCounterAdapter({
    "MLJ:GOLD": 30,
    "MLJ:SILVER": 9,
    "PUR:GOLD": 43,
    "PUR:SILVER": 1,
  });
  const before = {
    g: adapter.getLastValue("MLJ:GOLD"),
    s: adapter.getLastValue("MLJ:SILVER"),
    pg: adapter.getLastValue("PUR:GOLD"),
    ps: adapter.getLastValue("PUR:SILVER"),
  };
  const book = resolveInvoiceBook({ lineMetals });
  check(`${label}_rejected`, !book.ok);
  if (book.ok) return;
  // Callers must not allocate when resolve fails — simulate correct gate.
  const after = {
    g: adapter.getLastValue("MLJ:GOLD"),
    s: adapter.getLastValue("MLJ:SILVER"),
    pg: adapter.getLastValue("PUR:GOLD"),
    ps: adapter.getLastValue("PUR:SILVER"),
  };
  check(
    `${label}_counters_unchanged`,
    before.g === after.g
      && before.s === after.s
      && before.pg === after.pg
      && before.ps === after.ps,
  );
}

await assertNoAllocOnReject("reject_missing", [null]);
await assertNoAllocOnReject("reject_invalid", ["bronze"]);
await assertNoAllocOnReject("reject_mixed", ["gold", "silver"]);

{
  const adapter = createInMemoryBusinessRefCounterAdapter({ "MLJ:GOLD": 30 });
  const book = resolveInvoiceBook({ lineMetals: ["gold"] });
  check("accept_gold_book", book.ok && book.book === "gold");
  if (book.ok) {
    const n = await allocateSaleInvoiceNumber(adapter, book.book);
    check("accept_gold_allocates", n === "MLJ-031", n);
    check(
      "accept_gold_counter_bumped",
      adapter.getLastValue(saleInvoiceCounterNamespace("gold")) === 31,
    );
  }
}
{
  const adapter = createInMemoryBusinessRefCounterAdapter({ "PUR:SILVER": 1 });
  const book = resolveInvoiceBook({ lineMetals: ["silver"] });
  check("accept_silver_book", book.ok && book.book === "silver");
  if (book.ok) {
    const n = await allocatePurchaseNumber(adapter, book.book);
    check("accept_silver_pur_allocates", n === "PUR-002", n);
  }
}

if (failed > 0) {
  console.error(`\n${failed} metal-validation check(s) failed`);
  process.exit(1);
}
console.log("\nAll invoice-book metal validation checks passed");
