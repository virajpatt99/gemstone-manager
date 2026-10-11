/**
 * Movement reference generators use 4-digit suffixes (ADJ-0001, OS-0001, ...).
 */
import {
  nextMaterialAdjustmentReference,
  nextMaterialOpeningReference,
  nextOpeningStockReference,
  nextStockAdjustmentReference,
} from "../artifacts/api-server/src/lib/inventoryReferences.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

function mockTx(seqValue) {
  return {
    async execute() {
      return { rows: [{ next_num: seqValue }] };
    },
  };
}

check("adj_4digit", (await nextStockAdjustmentReference(mockTx(48))) === "ADJ-0048");
check("os_4digit", (await nextOpeningStockReference(mockTx(1))) === "OS-0001");
check("mos_4digit", (await nextMaterialOpeningReference(mockTx(12))) === "MOS-0012");
check("mad_4digit", (await nextMaterialAdjustmentReference(mockTx(3))) === "MAD-0003");

if (failed) process.exit(1);
console.log("\nAll inventory reference padding checks passed");
