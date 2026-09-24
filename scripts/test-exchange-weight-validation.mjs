/**
 * Exchange weight validation against sale line / product (no DB).
 */
import {
  validateExchangeItemWeights,
  weightsMatchForExchange,
} from "../artifacts/api-server/src/lib/exchangeHelpers.ts";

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

const saleItems = [{ id: 10, productId: 1, netWeight: "2.000" }];
const productWeights = new Map([[1, 2], [2, 3.5]]);

assert("matching returned weight ok", validateExchangeItemWeights(
  [{ originalSaleItemId: 10, productId: 1, weight: "2" }],
  [],
  saleItems,
  productWeights,
) === null);

assert("mismatched returned weight rejected", validateExchangeItemWeights(
  [{ originalSaleItemId: 10, productId: 1, weight: "5" }],
  [],
  saleItems,
  productWeights,
) != null);

assert("matching replacement product weight ok", validateExchangeItemWeights(
  [],
  [{ productId: 2, weight: "3.5" }],
  saleItems,
  productWeights,
) === null);

assert("mismatched replacement weight rejected", validateExchangeItemWeights(
  [],
  [{ productId: 2, weight: "5" }],
  saleItems,
  productWeights,
) != null);

assert("omitted returned weight allowed", validateExchangeItemWeights(
  [{ originalSaleItemId: 10, productId: 1, weight: null }],
  [],
  saleItems,
  productWeights,
) === null);

assert("custom replacement without productId skips product check", validateExchangeItemWeights(
  [],
  [{ productId: null, weight: "99" }],
  saleItems,
  productWeights,
) === null);

assert("weightsMatchForExchange tolerance", weightsMatchForExchange(2, 2.0005));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
