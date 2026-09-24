/**
 * Product quantity edit validation (no DB).
 */
import { parseProductQuantityInput } from "../artifacts/jewelry-shop/src/lib/productQuantityValidation.ts";

/** Mirrors server parseNonNegativeIntegerQuantity (productQuantityEdit.ts). */
function parseNonNegativeIntegerQuantity(raw) {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return null;
  return parseInt(text, 10);
}

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

check("zero", parseNonNegativeIntegerQuantity(0) === 0);
check("positive", parseNonNegativeIntegerQuantity(10) === 10);
check("string", parseNonNegativeIntegerQuantity("4") === 4);
check("negative", parseNonNegativeIntegerQuantity(-1) === null);
check("decimal", parseNonNegativeIntegerQuantity("4.5") === null);
check("decimal_num", parseNonNegativeIntegerQuantity(4.5) === null);
check("empty", parseNonNegativeIntegerQuantity("") === null);
check("alpha", parseNonNegativeIntegerQuantity("abc") === null);

check("client_zero", parseProductQuantityInput("0") === 0);
check("client_positive", parseProductQuantityInput("10") === 10);
check("client_negative", parseProductQuantityInput("-1") === null);
check("client_decimal", parseProductQuantityInput("2.5") === null);
check("client_trim", parseProductQuantityInput("  7  ") === 7);

if (failed) {
  console.error(`FAILED: ${failed}`);
  process.exit(1);
}
console.log("ALL_PRODUCT_QUANTITY_EDIT_CHECKS_PASS");
