import {
  appendVariantColor,
  getItemDisplayName as getDisplayName,
  type AppLanguage,
  type ItemDisplayInput,
} from "@workspace/jewellery-items";

export type { AppLanguage, ItemDisplayInput };

/** Central item display helper for UI and invoices. */
export function getItemDisplayName(
  input: ItemDisplayInput,
  language: AppLanguage,
): string {
  return getDisplayName(input, language);
}

/** Resolve display name from a product record (API snake_case or camelCase). */
export function productDisplayName(
  product: {
    name?: string | null;
    item_type_key?: string | null;
    itemTypeKey?: string | null;
    origin_type?: string | null;
    originType?: string | null;
    variant_color?: string | null;
    variantColor?: string | null;
  },
  language: AppLanguage,
): string {
  const origin = product.origin_type ?? product.originType;
  const stored = product.name?.trim();
  // Bill-only / customised SKUs must keep the free-text name, not the catalog type label.
  const base = origin === "bill_only" && stored
    ? stored
    : getDisplayName(
      {
        name: product.name,
        itemTypeKey: product.item_type_key ?? product.itemTypeKey,
      },
      language,
    );
  return appendVariantColor(base, product);
}

/**
 * Resolve line item name with transaction override priority.
 * Prefer sale-line description / productName from API (snapshot-aware) so reprints stay stable.
 * Customised (bill_only) lines always keep their description/name verbatim.
 */
export function lineItemDisplayName(
  item: {
    description?: string | null;
    transactionName?: string | null;
    productName?: string | null;
    itemTypeKey?: string | null;
    item_type_key?: string | null;
    originType?: string | null;
    origin_type?: string | null;
  },
  language: AppLanguage,
): string {
  const origin = item.origin_type ?? item.originType;
  const lineText = (item.transactionName ?? item.description)?.trim();
  const productName = item.productName?.trim() || null;

  if (origin === "bill_only") {
    return lineText || productName || "Item";
  }

  // Snapshot-aware API already prefers description in productName; keep that first.
  if (productName) return productName;
  if (lineText) return lineText;

  return getDisplayName(
    {
      transactionName: item.transactionName ?? item.description,
      name: item.productName,
      itemTypeKey: item.itemTypeKey ?? item.item_type_key,
    },
    language,
  );
}
