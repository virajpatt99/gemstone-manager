/**
 * Dry-run artifact validation (no DB).
 * Run: npm exec --prefix scripts tsx -- scripts/test-validate-business-ref-artifact.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDryRunArtifactFromRows,
  compareCounterNamespaces,
  compareDryRunArtifactToLive,
  comparePurchaseNumberDuplicates,
  recomputeBackfillFromRows,
} from "./lib/validate-business-ref-artifact.mjs";
import {
  formatProductBusinessRef,
  productBarcodeOrNull,
} from "../lib/jewellery-items/src/businessReferences.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = JSON.parse(
  fs.readFileSync(path.join(root, "scripts", "fixtures", "business-ref-synthetic.json"), "utf8"),
);

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const rowInput = {
  products: fixture.products,
  purchases: fixture.purchases,
  materialLots: fixture.materialLots,
  prefixCollisionNotes: [],
};

const live = recomputeBackfillFromRows(rowInput);
const artifact = buildDryRunArtifactFromRows(rowInput);
const self = compareDryRunArtifactToLive(live, artifact);
check("self_validate_no_mismatches", self.mismatches.length === 0, JSON.stringify(self.mismatches.slice(0, 2)));

const preservedPurchase = artifact.proposedMappings.purchases.every(
  (p) => p.preserved_existing_purchase_number === false,
);
check("fixture_purchases_all_new_numbers", preservedPurchase);

const mixedLive = recomputeBackfillFromRows({
  products: fixture.products.slice(0, 2),
  purchases: [
    { id: 1, bill_number: "LEG-1", purchase_number: "PUR-0010" },
    { id: 2, bill_number: "PUR-87282006" },
  ],
  materialLots: [],
});
check(
  "preserved_flag_on_existing_pur",
  mixedLive.purchaseMaps.find((p) => p.id === 1)?.preserved_existing_purchase_number === true,
);
check(
  "legacy_bill_untouched",
  mixedLive.purchaseMaps.find((p) => p.id === 2)?.legacy_bill_preserved === "PUR-87282006",
);

const mixedArtifact = buildDryRunArtifactFromRows({
  products: fixture.products.slice(0, 2),
  purchases: [
    { id: 1, bill_number: "LEG-1", purchase_number: "PUR-0010" },
    { id: 2, bill_number: "PUR-87282006" },
  ],
  materialLots: [],
});
mixedArtifact.proposedMappings.purchases.find((p) => p.id === 1).preserved_existing_purchase_number = false;
const flagMismatch = compareDryRunArtifactToLive(mixedLive, mixedArtifact);
check(
  "detect_preserved_flag_mismatch",
  flagMismatch.mismatches.some((m) => m.field === "preserved_existing_purchase_number"),
);

const counterMismatch = [];
compareCounterNamespaces(
  [{ namespace: "PUR", finalSequence: 3 }],
  [{ namespace: "PUR", finalSequence: 99 }],
  counterMismatch,
);
check("detect_counter_seed_mismatch", counterMismatch.length === 1);

const dupMismatch = [];
comparePurchaseNumberDuplicates(
  [{ purchase_number: "PUR-002", purchaseIds: [1, 2] }],
  [{ purchase_number: "PUR-002", purchaseIds: [1] }],
  dupMismatch,
);
check("detect_purchase_number_duplicate_mismatch", dupMismatch.length === 1);

const badCounterArtifact = buildDryRunArtifactFromRows(rowInput);
badCounterArtifact.counterNamespaces = [{ namespace: "PUR", finalSequence: 1 }];
const counterCompare = compareDryRunArtifactToLive(live, badCounterArtifact);
check(
  "full_compare_counter_namespaces",
  counterCompare.mismatches.some((m) => m.entity === "counterNamespaces"),
);

const dupRows = recomputeBackfillFromRows({
  products: [],
  purchases: [
    { id: 1, bill_number: "A", purchase_number: "PUR-001" },
    { id: 2, bill_number: "B", purchase_number: "PUR-001" },
  ],
  materialLots: [],
});
const dupArtifact = buildDryRunArtifactFromRows({
  products: [],
  purchases: [
    { id: 1, bill_number: "A", purchase_number: "PUR-001" },
    { id: 2, bill_number: "B", purchase_number: "PUR-001" },
  ],
  materialLots: [],
});
dupArtifact.purchaseNumberDuplicates = [];
const dupCompare = compareDryRunArtifactToLive(dupRows, dupArtifact);
check(
  "full_compare_purchase_number_duplicates",
  dupCompare.mismatches.some((m) => m.entity === "purchaseNumberDuplicates"),
);

const bizRef = formatProductBusinessRef({
  id: 1001,
  barcode: "MLJ00001001",
  displayCode: "GR9999",
  metalType: "gold",
});
// Human UI ref prefers persisted display_code; MLJ barcode stays secondary for scan/print.
check(
  "display_code_is_human_primary",
  bizRef.primary === "GR9999" && bizRef.kind === "display_code" && bizRef.secondary === "MLJ00001001",
);
// QR / WePrint / label payload must remain the MLJ barcode (never display_code).
const stickerSrc = fs.readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/stickerProduct.ts"),
  "utf8",
);
const labelSrc = fs.readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/labelDesignLayout.ts"),
  "utf8",
);
check(
  "barcode_still_primary_for_qr_path",
  productBarcodeOrNull("MLJ00001001") === "MLJ00001001"
    && bizRef.secondary === "MLJ00001001"
    && bizRef.primary !== "MLJ00001001"
    && stickerSrc.includes("return product.barcode ||")
    && labelSrc.includes("qrValue: productBarcodeValue(product)"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll validate-business-ref-artifact checks passed");
