/**
 * Stock adjustment reason validation (no DB).
 */
import {
  isStockReasonValid,
  stockReasonFieldError,
  STOCK_REASON_MIN_LENGTH,
} from "../artifacts/jewelry-shop/src/lib/stockReasonValidation.ts";
import { productStockBadgeKey } from "../artifacts/jewelry-shop/src/lib/productStockDisplay.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

check("min_length", STOCK_REASON_MIN_LENGTH === 3);
check("empty_invalid", !isStockReasonValid(""));
check("one_char", !isStockReasonValid("a"));
check("two_chars", !isStockReasonValid("ab"));
check("three_chars", isStockReasonValid("abc"));
check("long_valid", isStockReasonValid("New stock received or physical count correction"));
check("field_empty", stockReasonFieldError("") === "required");
check("field_two", stockReasonFieldError("ab") === "tooShort");
check("field_ok", stockReasonFieldError("abc") === null);
check("badge_in_stock", productStockBadgeKey(2, 0) === "inStock");
check("badge_zero_no_sales", productStockBadgeKey(0, 0) === "outOfStock");
check("badge_zero_sold", productStockBadgeKey(0, 1) === "sold");

if (failed) {
  console.error(`FAILED: ${failed}`);
  process.exit(1);
}
console.log("ALL_STOCK_REASON_VALIDATION_CHECKS_PASS");
