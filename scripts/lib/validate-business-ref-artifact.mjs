/**
 * Pure comparison of live backfill analysis vs dry-run JSON artifact (no DB).
 */
import {
  analyzeBackfillDryRun,
  partitionProductsForDisplayCodeBackfill,
  proposeMaterialLotMappings,
  proposeProductMappings,
  proposePurchaseMappings,
} from "../../lib/jewellery-items/src/businessReferenceBackfill.ts";

/**
 * @param {{
 *   products: import("../../lib/jewellery-items/src/businessReferenceBackfill.ts").ProductBackfillRow[];
 *   purchases: import("../../lib/jewellery-items/src/businessReferenceBackfill.ts").PurchaseBackfillRow[];
 *   materialLots: import("../../lib/jewellery-items/src/businessReferenceBackfill.ts").MaterialLotBackfillRow[];
 *   prefixCollisionNotes?: string[];
 *   stockMovementRefs?: { reference: string; count: number }[];
 * }} input
 */
export function recomputeBackfillFromRows(input) {
  const {
    products,
    purchases,
    materialLots,
    prefixCollisionNotes = [],
    stockMovementRefs = [],
  } = input;

  const productPartition = partitionProductsForDisplayCodeBackfill(products);
  const purchaseMaps = proposePurchaseMappings(purchases);
  const purchaseById = new Map(purchaseMaps.map((p) => [p.id, p]));
  const productMaps = proposeProductMappings(products);
  const lotMaps = proposeMaterialLotMappings(materialLots, purchaseById);

  const existingAssigned = {
    displayCodes: products.map((p) => p.display_code),
    purchaseNumbers: purchases.map((p) => p.purchase_number),
    lotCodes: materialLots.map((l) => l.lot_code),
  };

  const analysis = analyzeBackfillDryRun(
    productMaps,
    purchaseMaps,
    lotMaps,
    prefixCollisionNotes,
    stockMovementRefs,
    existingAssigned,
  );

  return {
    productPartition,
    productMaps,
    purchaseMaps,
    lotMaps,
    analysis,
    totals: {
      products: products.length,
      productsEligibleForDisplayCodeBackfill: productPartition.eligible.length,
      productsSkippedDisplayCodeBackfill: productPartition.skipped.length,
      purchases: purchases.length,
      materialLots: materialLots.length,
    },
  };
}

function compareList(mismatches, label, live, saved, idField, compareFields) {
  const savedById = new Map(saved.map((r) => [r[idField], r]));
  for (const row of live) {
    const s = savedById.get(row[idField]);
    if (!s) {
      mismatches.push({ entity: label, id: row[idField], issue: "missing_in_artifact" });
      continue;
    }
    for (const f of compareFields) {
      if (JSON.stringify(row[f]) !== JSON.stringify(s[f])) {
        mismatches.push({
          entity: label,
          id: row[idField],
          field: f,
          live: row[f],
          artifact: s[f],
        });
      }
    }
  }
  for (const s of saved) {
    if (!live.find((r) => r[idField] === s[idField])) {
      mismatches.push({ entity: label, id: s[idField], issue: "extra_in_artifact" });
    }
  }
}

function normalizeCounters(list) {
  return [...(list ?? [])].sort((a, b) => a.namespace.localeCompare(b.namespace));
}

export function compareCounterNamespaces(live, artifact, mismatches) {
  const L = normalizeCounters(live);
  const A = normalizeCounters(artifact);
  if (L.length !== A.length) {
    mismatches.push({
      entity: "counterNamespaces",
      issue: "length_mismatch",
      live: L.length,
      artifact: A.length,
    });
    return;
  }
  for (let i = 0; i < L.length; i++) {
    if (L[i].namespace !== A[i].namespace || L[i].finalSequence !== A[i].finalSequence) {
      mismatches.push({
        entity: "counterNamespaces",
        namespace: L[i].namespace,
        field: "finalSequence",
        live: L[i],
        artifact: A[i],
      });
    }
  }
}

function normalizePurchaseNumberDuplicates(list) {
  return [...(list ?? [])]
    .map((d) => ({
      purchase_number: String(d.purchase_number ?? "").trim().toUpperCase(),
      purchaseIds: [...(d.purchaseIds ?? [])].sort((a, b) => a - b),
    }))
    .sort((a, b) => a.purchase_number.localeCompare(b.purchase_number));
}

export function comparePurchaseNumberDuplicates(live, artifact, mismatches) {
  const L = normalizePurchaseNumberDuplicates(live);
  const A = normalizePurchaseNumberDuplicates(artifact);
  if (JSON.stringify(L) !== JSON.stringify(A)) {
    mismatches.push({
      entity: "purchaseNumberDuplicates",
      live: L,
      artifact: A,
    });
  }
}

/**
 * Compare recomputed live analysis to a dry-run artifact JSON object.
 * @returns {{ mismatches: object[]; counts: object }}
 */
export function compareDryRunArtifactToLive(live, artifact) {
  const mismatches = [];
  const { productMaps, purchaseMaps, lotMaps, analysis, totals, productPartition } = live;

  if (!artifact.proposedMappings) {
    mismatches.push({ entity: "artifact", issue: "missing_proposedMappings" });
    return { mismatches, counts: totals };
  }

  compareList(mismatches, "product", productMaps, artifact.proposedMappings.products ?? [], "id", [
    "barcode",
    "item_type_key",
    "metal_type",
    "category",
    "prefix",
    "prefixSource",
    "sequenceInPrefix",
    "proposed_display_code",
  ]);
  compareList(mismatches, "purchase", purchaseMaps, artifact.proposedMappings.purchases ?? [], "id", [
    "bill_number",
    "proposed_purchase_number",
    "legacy_bill_preserved",
    "bill_number_is_timestamp",
    "preserved_existing_purchase_number",
  ]);
  compareList(mismatches, "materialLot", lotMaps, artifact.proposedMappings.materialLots ?? [], "id", [
    "purchase_id",
    "material_name",
    "proposed_lot_code",
    "purchase_number",
    "lot_index_on_purchase",
  ]);

  if (artifact.totals?.products != null && totals.products !== artifact.totals.products) {
    mismatches.push({
      entity: "totals",
      field: "products",
      live: totals.products,
      artifact: artifact.totals.products,
    });
  }
  const artifactEligible =
    artifact.totals?.productsEligibleForDisplayCodeBackfill ?? artifact.proposedMappings?.products?.length;
  if (
    artifactEligible != null &&
    totals.productsEligibleForDisplayCodeBackfill !== artifactEligible
  ) {
    mismatches.push({
      entity: "totals",
      field: "productsEligibleForDisplayCodeBackfill",
      live: totals.productsEligibleForDisplayCodeBackfill,
      artifact: artifactEligible,
    });
  }
  if (artifact.totals?.purchases != null && totals.purchases !== artifact.totals.purchases) {
    mismatches.push({
      entity: "totals",
      field: "purchases",
      live: totals.purchases,
      artifact: artifact.totals.purchases,
    });
  }
  if (artifact.totals?.materialLots != null && totals.materialLots !== artifact.totals.materialLots) {
    mismatches.push({
      entity: "totals",
      field: "materialLots",
      live: totals.materialLots,
      artifact: artifact.totals.materialLots,
    });
  }

  compareCounterNamespaces(analysis.counterNamespaces, artifact.counterNamespaces, mismatches);
  comparePurchaseNumberDuplicates(analysis.purchaseNumberDuplicates, artifact.purchaseNumberDuplicates, mismatches);

  if (JSON.stringify(analysis.duplicateDisplayCodes) !== JSON.stringify(artifact.duplicateDisplayCodes ?? [])) {
    mismatches.push({
      entity: "duplicateDisplayCodes",
      live: analysis.duplicateDisplayCodes,
      artifact: artifact.duplicateDisplayCodes ?? [],
    });
  }
  if (JSON.stringify(analysis.purchaseBillDuplicates) !== JSON.stringify(artifact.purchaseBillDuplicates ?? [])) {
    mismatches.push({
      entity: "purchaseBillDuplicates",
      live: analysis.purchaseBillDuplicates,
      artifact: artifact.purchaseBillDuplicates ?? [],
    });
  }

  return { mismatches, counts: totals, productPartition };
}

/** Build a dry-run-shaped artifact from row data (for tests and offline checks). */
export function buildDryRunArtifactFromRows(input) {
  const live = recomputeBackfillFromRows(input);
  return {
    generatedAt: new Date().toISOString(),
    readOnly: true,
    totals: live.totals,
    prefixCollisionNotes: input.prefixCollisionNotes ?? [],
    duplicateDisplayCodes: live.analysis.duplicateDisplayCodes,
    purchaseBillDuplicates: live.analysis.purchaseBillDuplicates,
    purchaseNumberDuplicates: live.analysis.purchaseNumberDuplicates,
    counterNamespaces: live.analysis.counterNamespaces,
    proposedMappings: {
      products: live.analysis.products,
      purchases: live.analysis.purchases,
      materialLots: live.analysis.materialLots,
    },
  };
}
