/**
 * Product list weight formatting (no DB).
 */
import { formatProductListWeight } from "../artifacts/jewelry-shop/src/lib/productWeightDisplay.ts";

const t = (key) => ({ pcSingular: "pc", pcs: "pcs", weightTotalLabel: "total" }[key] ?? key);

let passed = 0;
let failed = 0;

function assert(name, cond) {
  if (cond) {
    passed += 1;
    console.log(`PASS: ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL: ${name}`);
  }
}

const multi = formatProductListWeight("2", 8, t);
assert("shows per-piece, pcs, and total", multi.includes("2g/pc") && multi.includes("8 pcs") && multi.includes("16g total"));

const single = formatProductListWeight("2", 1, t);
assert("single piece uses pc singular", single.includes("1 pc") && single.includes("2g total"));

const zeroQty = formatProductListWeight("2", 0, t);
assert("zero qty shows per-piece only", zeroQty === "2g/pc");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
