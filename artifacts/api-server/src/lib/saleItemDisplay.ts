/**
 * Invoice / API display name for a sale line (pure — no DB).
 * Prefer bill-time snapshots so reprints stay stable if the catalog name changes.
 */
export function saleLineProductDisplayName(input: {
  description?: string | null;
  productName?: string | null;
  liveProductName?: string | null;
  originType?: string | null;
  /** When true, never fall back to live catalogue name (modern snapshotted rows). */
  preferSnapshotOnly?: boolean;
}): string | null {
  const lineDescription = input.description?.trim() || null;
  if (lineDescription) return lineDescription;
  const snapName = input.productName?.trim() || null;
  if (snapName) return snapName;
  if (input.preferSnapshotOnly) return null;
  return input.liveProductName?.trim() || null;
}

/** True when this line already carries bill-time catalogue identity snapshots. */
export function saleItemHasCatalogueSnapshot(it: {
  productName?: string | null;
  description?: string | null;
  category?: string | null;
  itemTypeKey?: string | null;
  originType?: string | null;
}): boolean {
  return Boolean(
    (it.productName && String(it.productName).trim())
      || (it.description && String(it.description).trim())
      || (it.category && String(it.category).trim())
      || (it.itemTypeKey && String(it.itemTypeKey).trim())
      || (it.originType && String(it.originType).trim()),
  );
}
