import {
  analyzeBackfillDryRun,
  type BackfillDryRunResult,
  type ExistingAssignedRefs,
  type MaterialLotBackfillRow,
  type MaterialLotMapping,
  type ProductBackfillRow,
  type ProductMapping,
  type PurchaseBackfillRow,
  type PurchaseMapping,
  proposeMaterialLotMappings,
  proposeProductMappings,
  proposePurchaseMappings,
} from "./businessReferenceBackfill";

export type BackfillInputRows = {
  products: ProductBackfillRow[];
  purchases: PurchaseBackfillRow[];
  materialLots: MaterialLotBackfillRow[];
};

export type BackfillApplyValidation = {
  ok: boolean;
  abortReasons: string[];
};

export type BackfillApplySlice = {
  purchases: PurchaseMapping[];
  materialLots: MaterialLotMapping[];
  products: ProductMapping[];
  counterNamespaces: BackfillDryRunResult["counterNamespaces"];
};

/** Stable key for PostgreSQL advisory transaction lock (single backfill writer). */
export const BACKFILL_APPLY_ADVISORY_LOCK_KEY = 0x625f726566; // "b_ref" — business ref backfill

export function collectExistingAssignedRefs(rows: BackfillInputRows): ExistingAssignedRefs {
  return {
    displayCodes: rows.products.map((p) => p.display_code),
    purchaseNumbers: rows.purchases.map((p) => p.purchase_number),
    lotCodes: rows.materialLots.map((l) => l.lot_code),
  };
}

export function buildBackfillPlan(
  rows: BackfillInputRows,
  prefixCollisionNotes: string[] = [],
): BackfillDryRunResult {
  const existingAssigned = collectExistingAssignedRefs(rows);
  const purchaseMaps = proposePurchaseMappings(rows.purchases);
  const purchaseById = new Map(purchaseMaps.map((p) => [p.id, p]));
  const productMaps = proposeProductMappings(rows.products, undefined, existingAssigned);
  const lotMaps = proposeMaterialLotMappings(rows.materialLots, purchaseById, existingAssigned);
  return analyzeBackfillDryRun(
    productMaps,
    purchaseMaps,
    lotMaps,
    prefixCollisionNotes,
    [],
    existingAssigned,
  );
}

/** Rows that would receive UPDATE … SET (skips preserved purchase_number and existing lot/display codes). */
export function sliceBackfillApplyUpdates(plan: BackfillDryRunResult): BackfillApplySlice {
  return {
    purchases: plan.purchases.filter((p) => !p.preserved_existing_purchase_number),
    materialLots: plan.materialLots,
    products: plan.products,
    counterNamespaces: plan.counterNamespaces,
  };
}

export function findExistingRefCollisions(
  rows: BackfillInputRows,
  plan: BackfillDryRunResult,
): string[] {
  const errors: string[] = [];

  const displayOwner = new Map<string, number>();
  for (const p of rows.products) {
    const code = String(p.display_code ?? "").trim();
    if (code) displayOwner.set(code.toUpperCase(), p.id);
  }
  for (const m of plan.products) {
    const key = m.proposed_display_code.toUpperCase();
    const owner = displayOwner.get(key);
    if (owner != null && owner !== m.id) {
      errors.push(
        `display_code collision: ${m.proposed_display_code} already on product ${owner}, proposed for ${m.id}`,
      );
    }
  }

  const purchaseOwner = new Map<string, number>();
  for (const p of rows.purchases) {
    const pn = String(p.purchase_number ?? "").trim();
    if (pn) purchaseOwner.set(pn.toUpperCase(), p.id);
  }
  for (const m of plan.purchases) {
    if (m.preserved_existing_purchase_number) continue;
    const key = m.proposed_purchase_number.toUpperCase();
    const owner = purchaseOwner.get(key);
    if (owner != null && owner !== m.id) {
      errors.push(
        `purchase_number collision: ${m.proposed_purchase_number} already on purchase ${owner}, proposed for ${m.id}`,
      );
    }
  }

  const lotOwner = new Map<string, number>();
  for (const l of rows.materialLots) {
    const lc = String(l.lot_code ?? "").trim();
    if (lc) lotOwner.set(lc.toUpperCase(), l.id);
  }
  for (const m of plan.materialLots) {
    const key = m.proposed_lot_code.toUpperCase();
    const owner = lotOwner.get(key);
    if (owner != null && owner !== m.id) {
      errors.push(
        `lot_code collision: ${m.proposed_lot_code} already on lot ${owner}, proposed for ${m.id}`,
      );
    }
  }

  return errors;
}

export function getBackfillAbortReasons(
  plan: BackfillDryRunResult,
  rows: BackfillInputRows,
): string[] {
  const reasons: string[] = [];

  for (const d of plan.duplicateDisplayCodes) {
    reasons.push(
      `duplicate proposed display_code ${d.code} for product ids ${d.productIds.join(", ")}`,
    );
  }
  for (const d of plan.purchaseNumberDuplicates) {
    reasons.push(
      `duplicate proposed purchase_number ${d.purchase_number} for purchase ids ${d.purchaseIds.join(", ")}`,
    );
  }

  reasons.push(...findExistingRefCollisions(rows, plan));
  return reasons;
}

export function validateBackfillPlanForApply(
  plan: BackfillDryRunResult,
  rows: BackfillInputRows,
): BackfillApplyValidation {
  const abortReasons = getBackfillAbortReasons(plan, rows);
  return { ok: abortReasons.length === 0, abortReasons };
}

/** Counter UPSERT targets: last_value must be ≥ max assigned sequence per namespace. */
export function counterSeedRows(
  counterNamespaces: BackfillDryRunResult["counterNamespaces"],
): { namespace: string; lastValue: number }[] {
  return counterNamespaces.map(({ namespace, finalSequence }) => ({
    namespace,
    lastValue: finalSequence,
  }));
}

export function normalizeNullableText(value: string | null | undefined): string | null {
  const t = String(value ?? "").trim();
  return t.length ? t : null;
}
