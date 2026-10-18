/**
 * Offline: Product Stock barcode column must never show display_code.
 */
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mod = await import(
  pathToFileURL(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../artifacts/jewelry-shop/src/lib/inventoryReportCells.ts",
    ),
  ).href
);

const { inventoryReportProductIdentifierCell } = mod;

const row = {
  id: 62,
  barcode: "MLJ-ABC",
  display_code: "GR0062",
  item_type_key: null,
  category: "ring",
  metal_type: "gold",
};

assert.equal(inventoryReportProductIdentifierCell("barcode", row), "MLJ-ABC");
assert.equal(
  inventoryReportProductIdentifierCell("barcode", { ...row, barcode: "" }),
  "—",
);
assert.notEqual(
  inventoryReportProductIdentifierCell("barcode", row),
  "GR0062",
);
const code = inventoryReportProductIdentifierCell("display_code", row);
assert.ok(typeof code === "string" && code.length > 0);
assert.notEqual(code, "MLJ-ABC"); // display_code path uses business ref, not raw barcode alone necessarily

console.log("PASS test-inventory-report-cells");
