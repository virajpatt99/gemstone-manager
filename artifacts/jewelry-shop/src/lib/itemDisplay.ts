import {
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
  },
  language: AppLanguage,
): string {
  return getDisplayName(
    {
      name: product.name,
      itemTypeKey: product.item_type_key ?? product.itemTypeKey,
    },
    language,
  );
}

/** Resolve line item name with transaction override priority. */
export function lineItemDisplayName(
  item: {
    description?: string | null;
    transactionName?: string | null;
    productName?: string | null;
    itemTypeKey?: string | null;
    item_type_key?: string | null;
  },
  language: AppLanguage,
): string {
  return getDisplayName(
    {
      transactionName: item.transactionName ?? item.description,
      name: item.productName,
      itemTypeKey: item.itemTypeKey ?? item.item_type_key,
    },
    language,
  );
}
