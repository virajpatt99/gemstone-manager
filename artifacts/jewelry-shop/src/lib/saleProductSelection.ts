import type { AppLanguage } from "@workspace/jewellery-items";
import { isDesignParent, isVariantActive } from "@workspace/jewellery-items";
import { productDisplayName } from "./itemDisplay.ts";
import { isInventoryCatalogProduct } from "../../../../lib/jewellery-items/src/inventoryCatalog.ts";
import { productNeedsStockBeforeSale } from "./saleStockIntake.ts";

const SEARCH_LANGS: AppLanguage[] = ["en", "gu", "hi"];

function productNameHaystack(product: any): string {
  const parts = [
    String(product.name ?? ""),
    String(product.variant_color ?? product.variantColor ?? ""),
    String(product.barcode ?? ""),
    String(product.display_code ?? product.displayCode ?? ""),
  ];
  for (const language of SEARCH_LANGS) {
    parts.push(productDisplayName(product, language));
  }
  return parts.join(" ").toLowerCase();
}

export function isProductSelectableForSale(
  product: { quantity?: number | string | null; status?: string | null },
  availableQty: number,
): boolean {
  return !isDesignParent(product) && isVariantActive(product) && !productNeedsStockBeforeSale(product) && availableQty > 0;
}

/** Name search for normal billing — empty query shows nothing; in-stock only when searching. */
export function filterSaleNameSearchProducts(
  products: any[],
  query: string,
  availableQtyFor: (product: any) => number,
): any[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  return products
    .filter((p) => isInventoryCatalogProduct(p))
    .filter((p) => isProductSelectableForSale(p, availableQtyFor(p)))
    .filter((p) => productNameHaystack(p).includes(q))
    .slice()
    .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")))
    .slice(0, 50);
}

export function filterSalePickerProducts(
  products: any[],
  query: string,
  mode: "barcode" | "name" | "id",
  availableQtyFor: (product: any) => number,
): any[] {
  const q = query.trim().toLowerCase();

  let filtered = products;
  if (q) {
    if (mode === "barcode") {
      filtered = products.filter((p) => {
        const barcode = String(p.barcode ?? "").toLowerCase();
        return barcode.includes(q);
      });
    } else if (mode === "name") {
      filtered = products.filter((p) => {
        const color = String(p.variant_color ?? p.variantColor ?? "").toLowerCase();
        return String(p.name ?? "").toLowerCase().includes(q) || color.includes(q);
      });
    } else {
      filtered = products.filter((p) => String(p.id).includes(q));
    }
  } else {
    filtered = products
      .filter((p) => isInventoryCatalogProduct(p))
      .filter((p) => isProductSelectableForSale(p, availableQtyFor(p)));
  }

  return filtered
    .slice()
    .sort((a, b) => {
      const aSelectable = isProductSelectableForSale(a, availableQtyFor(a)) ? 0 : 1;
      const bSelectable = isProductSelectableForSale(b, availableQtyFor(b)) ? 0 : 1;
      if (aSelectable !== bSelectable) return aSelectable - bSelectable;
      return String(a.name ?? "").localeCompare(String(b.name ?? ""));
    })
    .slice(0, 50);
}

export function findExactSaleProduct(
  products: any[],
  query: string,
  mode: "barcode" | "name" | "id",
): any | null {
  const q = query.trim();
  if (!q) return null;

  if (mode === "barcode") {
    const lower = q.toLowerCase();
    const match =
      products.find((p) => String(p.barcode ?? "").toLowerCase() === lower) ??
      products.find((p) => String(p.display_code ?? p.displayCode ?? "").toLowerCase() === lower) ??
      null;
    return match && !isDesignParent(match) ? match : null;
  }
  if (mode === "id") {
    const id = parseInt(q, 10);
    if (!Number.isFinite(id)) return null;
    return products.find((p) => p.id === id) ?? null;
  }
  const lower = q.toLowerCase();
  return products.find((p) => {
    const name = String(p.name ?? "").toLowerCase();
    return name === lower;
  }) ?? null;
}
