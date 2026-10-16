/**
 * Sale product picker filtering (no DB).
 * Uses a Node resolve hook so @workspace/jewellery-items does not load the full package barrel under plain node.
 * Run: node scripts/test-sale-product-selection.mjs
 */
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const hooks = pathToFileURL(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "lib", "jewellery-items-test-hooks.mjs"),
).href;
register(hooks);

const {
  filterSalePickerProducts,
  filterSaleNameSearchProducts,
  findExactSaleProduct,
  isProductSelectableForSale,
} = await import("../artifacts/jewelry-shop/src/lib/saleProductSelection.ts");

const products = [
  { id: 1432, name: "Finger Ring", barcode: "MLJ00001432", purity: "22K", weight: "10.500", quantity: 4, status: "in_stock" },
  { id: 1431, name: "Gold Earring", barcode: "MLJ00001431", purity: "22K", weight: "2.000", quantity: 6, status: "in_stock" },
  { id: 900, name: "Empty Ring", barcode: "MLJ00000900", purity: "22K", weight: "1.000", quantity: 0, status: "sold" },
];

const avail = (p) => parseInt(String(p.quantity), 10) || 0;

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

check("default_in_stock_only", filterSalePickerProducts(products, "", "name", avail).length === 2);
check("default_includes_ring", filterSalePickerProducts(products, "", "name", avail).some((p) => p.id === 1432));
check("search_ring", filterSalePickerProducts(products, "Ring", "name", avail).some((p) => p.id === 1432));
check("search_barcode", filterSalePickerProducts(products, "MLJ00001432", "barcode", avail).length === 1);
check("search_id", filterSalePickerProducts(products, "1431", "id", avail).length === 1);
check("search_shows_oos", filterSalePickerProducts(products, "Empty", "name", avail).some((p) => p.id === 900));
check("selectable_in_stock", isProductSelectableForSale(products[0], 4));
check("not_selectable_zero", !isProductSelectableForSale(products[2], 0));
check("exact_barcode", findExactSaleProduct(products, "MLJ00001432", "barcode")?.id === 1432);
check("exact_id", findExactSaleProduct(products, "1432", "id")?.id === 1432);
check("name_empty_no_list", filterSaleNameSearchProducts(products, "", avail).length === 0);
check("name_search_ring", filterSaleNameSearchProducts(products, "ring", avail).some((p) => p.id === 1432));
check("name_hides_oos", !filterSaleNameSearchProducts(products, "Empty", avail).some((p) => p.id === 900));
check("name_partial", filterSaleNameSearchProducts(products, "ear", avail).some((p) => p.id === 1431));

if (failed) {
  console.error(`FAILED: ${failed}`);
  process.exit(1);
}
console.log("ALL_SALE_PRODUCT_SELECTION_CHECKS_PASS");
