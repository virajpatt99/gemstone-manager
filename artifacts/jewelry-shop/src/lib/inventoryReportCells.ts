import { formatProductBusinessRef, getJewelleryItemType } from "@workspace/jewellery-items";

/**
 * Text for one Product Stock / product-coded report cell.
 * Barcode column must show products.barcode only — never display_code (e.g. GR0062).
 */
export function inventoryReportProductIdentifierCell(
  col: "barcode" | "display_code" | "product_code",
  row: {
    id?: unknown;
    barcode?: unknown;
    display_code?: unknown;
    item_type_key?: unknown;
    category?: unknown;
    metal_type?: unknown;
  },
): string {
  if (col === "barcode") {
    const barcode = String(row.barcode ?? "").trim();
    return barcode || "—";
  }

  const master = row.item_type_key ? getJewelleryItemType(String(row.item_type_key)) : undefined;
  const ref = formatProductBusinessRef({
    id: Number(row.id ?? 0),
    barcode: (row.barcode ?? null) as string | null,
    displayCode: (row.display_code ?? null) as string | null,
    itemTypeKey: (row.item_type_key ?? null) as string | null,
    category: (row.category ?? null) as string | null,
    jewelleryCategory: master?.category ?? null,
    metalType: (row.metal_type ?? null) as string | null,
  });
  return ref.primary;
}
