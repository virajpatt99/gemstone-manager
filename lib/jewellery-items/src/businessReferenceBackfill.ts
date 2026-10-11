import {
  MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE,
  PURCHASE_COUNTER_NAMESPACE,
  materialLotCounterNamespace,
} from "./businessReferenceAllocator";
import {
  ITEM_TYPE_DISPLAY_PREFIX,
  formatMaterialLotDisplayCode,
  formatProductDisplayCode,
  formatPurchaseDisplayNumber,
  isTimestampPurchaseBillNumber,
  resolveProductDisplayPrefix,
  type NumberingJewelleryCategory,
  type ProductDisplayPrefix,
} from "./businessReferenceNumbering";

export type ProductBackfillSkipReason = "missing_barcode" | "has_display_code";

export type ProductBackfillRow = {
  id: number;
  name?: string | null;
  barcode?: string | null;
  /** Future column — when set, row is not reassigned by backfill planner. */
  display_code?: string | null;
  item_type_key?: string | null;
  metal_type?: string | null;
  category?: string | null;
  jewelleryCategory?: NumberingJewelleryCategory | null;
};

export type PurchaseBackfillSkipReason = "has_purchase_number";

export type PurchaseBackfillRow = {
  id: number;
  bill_number: string;
  /** When set to a valid PUR-#### value, row keeps this number (no new proposal). */
  purchase_number?: string | null;
};

export type MaterialLotBackfillRow = {
  id: number;
  purchase_id: number | null;
  material_name?: string | null;
  /** When set, row is not reassigned by backfill planner. */
  lot_code?: string | null;
};

/** Already-assigned refs in DB — used only to raise counter seed targets (no overwrites). */
export type ExistingAssignedRefs = {
  displayCodes?: (string | null | undefined)[];
  purchaseNumbers?: (string | null | undefined)[];
  lotCodes?: (string | null | undefined)[];
};

export type ProductMapping = ProductBackfillRow & {
  prefix: ProductDisplayPrefix;
  prefixSource: "item_type_override" | "category_fallback" | "ambiguous_name";
  sequenceInPrefix: number;
  proposed_display_code: string;
};

export type PurchaseMapping = PurchaseBackfillRow & {
  sequence: number;
  proposed_purchase_number: string;
  bill_number_is_timestamp: boolean;
  legacy_bill_preserved: string;
  /** True when `proposed_purchase_number` is the stored value, not a newly allocated code. */
  preserved_existing_purchase_number: boolean;
};

export type MaterialLotMapping = MaterialLotBackfillRow & {
  proposed_lot_code: string;
  purchase_number: string | null;
  lot_index_on_purchase: number;
};

export type BackfillDryRunResult = {
  products: ProductMapping[];
  purchases: PurchaseMapping[];
  materialLots: MaterialLotMapping[];
  duplicateDisplayCodes: { code: string; productIds: number[] }[];
  prefixAmbiguities: {
    kind: "shared_prefix_item_types" | "missing_item_type_key" | "unknown_item_type_key";
    detail: string;
    productIds?: number[];
  }[];
  purchaseBillDuplicates: { bill_number: string; purchaseIds: number[] }[];
  purchaseNumberDuplicates: { purchase_number: string; purchaseIds: number[] }[];
  counterNamespaces: { namespace: string; finalSequence: number }[];
  stockMovementReferenceSample: { reference: string; count: number }[];
};

function prefixSourceForRow(row: ProductBackfillRow): ProductMapping["prefixSource"] {
  const key = String(row.item_type_key ?? "").trim();
  if (!key) return "ambiguous_name";
  if (ITEM_TYPE_DISPLAY_PREFIX[key]) return "item_type_override";
  return "category_fallback";
}

/** Matches migration spec: non-empty barcode and no existing display_code. */
export function isProductEligibleForDisplayCodeBackfill(row: ProductBackfillRow): boolean {
  if (String(row.display_code ?? "").trim()) return false;
  return String(row.barcode ?? "").trim().length > 0;
}

export function partitionProductsForDisplayCodeBackfill(rows: ProductBackfillRow[]): {
  eligible: ProductBackfillRow[];
  skipped: { id: number; reason: ProductBackfillSkipReason }[];
} {
  const eligible: ProductBackfillRow[] = [];
  const skipped: { id: number; reason: ProductBackfillSkipReason }[] = [];
  for (const row of rows) {
    if (String(row.display_code ?? "").trim()) {
      skipped.push({ id: row.id, reason: "has_display_code" });
    } else if (!String(row.barcode ?? "").trim()) {
      skipped.push({ id: row.id, reason: "missing_barcode" });
    } else {
      eligible.push(row);
    }
  }
  return { eligible, skipped };
}

/** Valid stored purchase_number (PUR-####). Does not treat legacy bill_number as purchase_number. */
export function isPurchaseEligibleForPurchaseNumberBackfill(row: PurchaseBackfillRow): boolean {
  return parseStoredPurchaseNumber(row.purchase_number) == null;
}

export function partitionPurchasesForPurchaseNumberBackfill(rows: PurchaseBackfillRow[]): {
  eligible: PurchaseBackfillRow[];
  skipped: { id: number; reason: PurchaseBackfillSkipReason; purchase_number: string }[];
} {
  const eligible: PurchaseBackfillRow[] = [];
  const skipped: { id: number; reason: PurchaseBackfillSkipReason; purchase_number: string }[] = [];
  for (const row of rows) {
    const stored = String(row.purchase_number ?? "").trim();
    const seq = parseStoredPurchaseNumber(stored);
    if (seq != null) {
      skipped.push({ id: row.id, reason: "has_purchase_number", purchase_number: stored });
    } else {
      eligible.push(row);
    }
  }
  return { eligible, skipped };
}

/**
 * Propose PUR-#### for purchases missing a valid purchase_number.
 * Preserves existing purchase_number values and bill_number; skips sequences already taken.
 */
export function proposePurchaseMappings(rows: PurchaseBackfillRow[]): PurchaseMapping[] {
  const sorted = [...rows].sort((a, b) => a.id - b.id);
  const usedSequences = new Set<number>();

  for (const row of sorted) {
    const seq = parseStoredPurchaseNumber(row.purchase_number);
    if (seq != null) usedSequences.add(seq);
  }

  let nextCandidate = 1;
  const takeNextSequence = (): number => {
    while (usedSequences.has(nextCandidate)) nextCandidate += 1;
    const seq = nextCandidate;
    usedSequences.add(seq);
    nextCandidate += 1;
    return seq;
  };

  return sorted.map((row) => {
    const legacy = row.bill_number;
    const billMeta = {
      bill_number_is_timestamp: isTimestampPurchaseBillNumber(legacy),
      legacy_bill_preserved: legacy,
    };
    const stored = String(row.purchase_number ?? "").trim();
    const existingSeq = parseStoredPurchaseNumber(stored);
    if (existingSeq != null) {
      return {
        ...row,
        sequence: existingSeq,
        proposed_purchase_number: stored,
        preserved_existing_purchase_number: true,
        ...billMeta,
      };
    }
    const sequence = takeNextSequence();
    return {
      ...row,
      sequence,
      proposed_purchase_number: formatPurchaseDisplayNumber(sequence),
      preserved_existing_purchase_number: false,
      ...billMeta,
    };
  });
}

function maxSequenceInPrefixFromExistingDisplayCodes(
  prefix: string,
  existing?: ExistingAssignedRefs,
): number {
  let max = 0;
  for (const code of existing?.displayCodes ?? []) {
    const parsed = parseStoredProductDisplayCode(code);
    if (parsed?.prefix === prefix) {
      max = Math.max(max, parsed.sequence);
    }
  }
  return max;
}

export function proposeProductMappings(
  rows: ProductBackfillRow[],
  resolveCategory?: (row: ProductBackfillRow) => NumberingJewelleryCategory | null,
  existingAssigned?: ExistingAssignedRefs,
): ProductMapping[] {
  const { eligible } = partitionProductsForDisplayCodeBackfill(rows);
  const enriched = eligible.map((row) => {
    const jewelleryCategory = row.jewelleryCategory ?? resolveCategory?.(row) ?? null;
    const prefix = resolveProductDisplayPrefix({
      itemTypeKey: row.item_type_key,
      metalType: row.metal_type,
      jewelleryCategory,
      legacyCategory: row.category,
    });
    return {
      row,
      prefix,
      prefixSource: prefixSourceForRow(row),
    };
  });

  const byPrefix = new Map<string, typeof enriched>();
  for (const e of enriched) {
    const list = byPrefix.get(e.prefix) ?? [];
    list.push(e);
    byPrefix.set(e.prefix, list);
  }

  const out: ProductMapping[] = [];
  for (const [, group] of byPrefix) {
    group.sort((a, b) => a.row.id - b.row.id);
    const baseSeq = maxSequenceInPrefixFromExistingDisplayCodes(group[0]?.prefix ?? "", existingAssigned);
    group.forEach((e, idx) => {
      const seq = baseSeq + idx + 1;
      out.push({
        ...e.row,
        prefix: e.prefix,
        prefixSource: e.prefixSource,
        sequenceInPrefix: seq,
        proposed_display_code: formatProductDisplayCode(e.prefix, seq),
      });
    });
  }
  return out.sort((a, b) => a.id - b.id);
}

export function isMaterialLotEligibleForLotCodeBackfill(row: MaterialLotBackfillRow): boolean {
  return !String(row.lot_code ?? "").trim();
}

function maxLotSequenceForNamespace(namespace: string, existing?: ExistingAssignedRefs): number {
  let max = 0;
  for (const code of existing?.lotCodes ?? []) {
    const parsed = parseStoredMaterialLotCode(code);
    if (parsed?.namespace === namespace) {
      max = Math.max(max, parsed.sequence);
    }
  }
  return max;
}

export function proposeMaterialLotMappings(
  lots: MaterialLotBackfillRow[],
  purchaseById: Map<number, PurchaseMapping>,
  existingAssigned?: ExistingAssignedRefs,
): MaterialLotMapping[] {
  const eligible = lots.filter(isMaterialLotEligibleForLotCodeBackfill);
  const byPurchase = new Map<number, MaterialLotBackfillRow[]>();
  const orphan: MaterialLotBackfillRow[] = [];
  for (const lot of eligible) {
    if (lot.purchase_id == null) orphan.push(lot);
    else {
      const list = byPurchase.get(lot.purchase_id) ?? [];
      list.push(lot);
      byPurchase.set(lot.purchase_id, list);
    }
  }

  const mappings: MaterialLotMapping[] = [];

  for (const [purchaseId, group] of byPurchase) {
    const pur = purchaseById.get(purchaseId);
    const purchaseNumber = pur?.proposed_purchase_number ?? null;
    const ns = materialLotCounterNamespace(purchaseNumber);
    const baseSeq = maxLotSequenceForNamespace(ns, existingAssigned);
    group.sort((a, b) => a.id - b.id);
    group.forEach((lot, i) => {
      const seq = baseSeq + i + 1;
      mappings.push({
        ...lot,
        purchase_number: purchaseNumber,
        lot_index_on_purchase: seq,
        proposed_lot_code: formatMaterialLotDisplayCode({
          sequence: seq,
          purchaseDisplayNumber: purchaseNumber,
        }),
      });
    });
  }

  const orphanBase = maxLotSequenceForNamespace(MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE, existingAssigned);
  orphan.sort((a, b) => a.id - b.id);
  orphan.forEach((lot, i) => {
    const seq = orphanBase + i + 1;
    mappings.push({
      ...lot,
      purchase_number: null,
      lot_index_on_purchase: seq,
      proposed_lot_code: formatMaterialLotDisplayCode({ sequence: seq }),
    });
  });

  return mappings.sort((a, b) => a.id - b.id);
}

/** Parse stored product display_code (e.g. GR0001) for counter seeding. */
export function parseStoredProductDisplayCode(code: string | null | undefined): {
  prefix: string;
  sequence: number;
} | null {
  const m = String(code ?? "").trim().match(/^([GS][A-Z]{1,2})(\d+)$/);
  if (!m) return null;
  const sequence = Number(m[2]);
  if (!Number.isFinite(sequence) || sequence < 1) return null;
  return { prefix: m[1], sequence };
}

/** Parse stored purchase_number (PUR-0001) for counter seeding. */
export function parseStoredPurchaseNumber(code: string | null | undefined): number | null {
  const m = String(code ?? "").trim().match(/^PUR-(\d+)$/i);
  if (!m) return null;
  const sequence = Number(m[1]);
  return Number.isFinite(sequence) && sequence >= 1 ? sequence : null;
}

/** Parse stored lot_code for counter namespace + sequence (matches formatMaterialLotDisplayCode). */
export function parseStoredMaterialLotCode(code: string | null | undefined): {
  namespace: string;
  sequence: number;
} | null {
  const trimmed = String(code ?? "").trim();
  const linked = trimmed.match(/^LOT-(PUR-\d+)-(\d+)$/i);
  if (linked) {
    const sequence = Number(linked[2]);
    if (!Number.isFinite(sequence) || sequence < 1) return null;
    return { namespace: materialLotCounterNamespace(linked[1]), sequence };
  }
  const orphan = trimmed.match(/^LOT-(\d+)$/i);
  if (orphan) {
    const sequence = Number(orphan[1]);
    if (!Number.isFinite(sequence) || sequence < 1) return null;
    return { namespace: MATERIAL_LOT_ORPHAN_COUNTER_NAMESPACE, sequence };
  }
  return null;
}

/**
 * Counter seed targets after backfill: max sequence per namespace from proposed mappings
 * plus any already-assigned codes (does not change bill_number, barcode, or movement refs).
 */
export function buildCounterNamespaceSeeds(
  products: ProductMapping[],
  purchases: PurchaseMapping[],
  materialLots: MaterialLotMapping[],
  existing: ExistingAssignedRefs = {},
): BackfillDryRunResult["counterNamespaces"] {
  const maxByNs = new Map<string, number>();

  const bump = (namespace: string, sequence: number) => {
    const ns = namespace.trim();
    if (!ns || !Number.isFinite(sequence) || sequence < 1) return;
    maxByNs.set(ns, Math.max(maxByNs.get(ns) ?? 0, Math.floor(sequence)));
  };

  for (const p of products) {
    bump(p.prefix, p.sequenceInPrefix);
  }
  for (const p of purchases) {
    bump(PURCHASE_COUNTER_NAMESPACE, p.sequence);
  }
  for (const lot of materialLots) {
    bump(materialLotCounterNamespace(lot.purchase_number), lot.lot_index_on_purchase);
  }

  for (const code of existing.displayCodes ?? []) {
    const parsed = parseStoredProductDisplayCode(code);
    if (parsed) bump(parsed.prefix, parsed.sequence);
  }
  for (const pn of existing.purchaseNumbers ?? []) {
    const seq = parseStoredPurchaseNumber(pn);
    if (seq != null) bump(PURCHASE_COUNTER_NAMESPACE, seq);
  }
  for (const lc of existing.lotCodes ?? []) {
    const parsed = parseStoredMaterialLotCode(lc);
    if (parsed) bump(parsed.namespace, parsed.sequence);
  }

  return [...maxByNs.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([namespace, finalSequence]) => ({ namespace, finalSequence }));
}

export function analyzeBackfillDryRun(
  products: ProductMapping[],
  purchases: PurchaseMapping[],
  materialLots: MaterialLotMapping[],
  prefixCollisionNotes: string[] = [],
  stockMovementRefs: { reference: string; count: number }[] = [],
  existingAssigned: ExistingAssignedRefs = {},
): BackfillDryRunResult {
  const codeMap = new Map<string, number[]>();
  for (const p of products) {
    const ids = codeMap.get(p.proposed_display_code) ?? [];
    ids.push(p.id);
    codeMap.set(p.proposed_display_code, ids);
  }
  const duplicateDisplayCodes = [...codeMap.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([code, productIds]) => ({ code, productIds }));

  const billMap = new Map<string, number[]>();
  for (const p of purchases) {
    const ids = billMap.get(p.bill_number) ?? [];
    ids.push(p.id);
    billMap.set(p.bill_number, ids);
  }
  const purchaseBillDuplicates = [...billMap.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([bill_number, purchaseIds]) => ({ bill_number, purchaseIds }));

  const purchaseNumMap = new Map<string, number[]>();
  for (const p of purchases) {
    const key = String(p.proposed_purchase_number ?? "").trim().toUpperCase();
    if (!key) continue;
    const ids = purchaseNumMap.get(key) ?? [];
    ids.push(p.id);
    purchaseNumMap.set(key, ids);
  }
  const purchaseNumberDuplicates = [...purchaseNumMap.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([purchase_number, purchaseIds]) => ({ purchase_number, purchaseIds }));

  const prefixAmbiguities: BackfillDryRunResult["prefixAmbiguities"] = prefixCollisionNotes.map((detail) => ({
    kind: "shared_prefix_item_types",
    detail,
  }));

  for (const p of products) {
    if (!p.item_type_key) {
      prefixAmbiguities.push({
        kind: "missing_item_type_key",
        detail: `Product ${p.id} "${p.name ?? ""}" → prefix ${p.prefix} (${p.prefixSource})`,
        productIds: [p.id],
      });
    }
  }

  const counterNamespaces = buildCounterNamespaceSeeds(
    products,
    purchases,
    materialLots,
    existingAssigned,
  );

  return {
    products,
    purchases,
    materialLots,
    duplicateDisplayCodes,
    prefixAmbiguities,
    purchaseBillDuplicates,
    purchaseNumberDuplicates,
    counterNamespaces,
    stockMovementReferenceSample: stockMovementRefs,
  };
}
