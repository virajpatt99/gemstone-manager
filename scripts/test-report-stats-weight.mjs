/**
 * Focused sales report gram totals (no DB).
 */
import { computeReportLineWeightGrams } from "../artifacts/api-server/src/lib/reportStats.ts";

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

assert("5 pcs × 2g = 10g", computeReportLineWeightGrams("2", 5) === 10);
assert("1 pc × 2g = 2g", computeReportLineWeightGrams("2", 1) === 2);
assert("defaults pcs to 1", computeReportLineWeightGrams("2.5", null) === 2.5);
assert("3 dp rounding", computeReportLineWeightGrams("1.111", 3) === 3.333);
assert("invalid weight is 0", computeReportLineWeightGrams("", 5) === 0);
assert("zero pcs treated as 1", computeReportLineWeightGrams("2", 0) === 2);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
