/**
 * E2E: Sales existing-product selection APIs (disposable E2E records, cleaned up).
 * Run: node scripts/e2e-sales-product-selection.mjs
 */
import {
  api,
  cleanupTracked,
  createProductWithStock,
  createTracker,
  e2eBarcode,
  e2eName,
  loginOwner,
  makeExpect,
  track,
} from "./e2e-helpers.mjs";
import {
  filterSalePickerProducts,
  isProductSelectableForSale,
} from "../artifacts/jewelry-shop/src/lib/saleProductSelection.ts";

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  try {
    const inStock = await createProductWithStock(owner.cookie, {
      name: e2eName("Sale Pick Ring"),
      category: "rings",
      weight: "10.500",
      purity: "22K",
      quantity: 4,
      barcode: e2eBarcode("SEL-RING"),
      metal_type: "gold",
    });
    track(tracker, "products", inStock.body?.id);
    expect("01_in_stock_created", inStock.status === 201 && inStock.body?.quantity === 4);

    const zeroStock = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Sale Pick Empty"),
        category: "rings",
        weight: "1.000",
        purity: "22K",
        barcode: e2eBarcode("SEL-EMPTY"),
        metal_type: "gold",
      }),
    });
    track(tracker, "products", zeroStock.body?.id);
    expect("02_zero_stock_created", zeroStock.status === 201 && zeroStock.body?.quantity === 0);

    const listRes = await api("/products", owner.cookie);
    const list = Array.isArray(listRes.body) ? listRes.body : [];
    expect("03_list_includes_in_stock", list.some((p) => p.id === inStock.body.id && p.quantity === 4));

    const avail = (p) => p.quantity ?? 0;
    const defaultPicker = filterSalePickerProducts(list, "", "name", avail);
    expect("04_default_picker_has_in_stock", defaultPicker.some((p) => p.id === inStock.body.id));
    expect("05_default_picker_hides_zero", !defaultPicker.some((p) => p.id === zeroStock.body.id));

    const ringSearch = filterSalePickerProducts(list, inStock.body.name.split(" ").slice(-1)[0], "name", avail);
    expect("06_name_search_finds_ring", ringSearch.some((p) => p.id === inStock.body.id));

    const bcSearch = filterSalePickerProducts(list, inStock.body.barcode, "barcode", avail);
    expect("07_barcode_search_finds_ring", bcSearch.some((p) => p.id === inStock.body.id));

    const idSearch = filterSalePickerProducts(list, String(inStock.body.id), "id", avail);
    expect("08_id_search_finds_ring", idSearch.some((p) => p.id === inStock.body.id));

    const bcLookup = await api(`/products/barcode/${encodeURIComponent(inStock.body.barcode)}`, owner.cookie);
    expect("09_barcode_api_ok", bcLookup.status === 200 && bcLookup.body?.id === inStock.body.id);

    const badBc = await api("/products/barcode/DOES-NOT-EXIST-6K", owner.cookie);
    expect("10_bad_barcode_404", badBc.status === 404);

    const freshZero = list.find((p) => p.id === zeroStock.body.id) ?? zeroStock.body;
    expect("11_zero_not_selectable", !isProductSelectableForSale(freshZero, freshZero.quantity ?? 0));

    const freshIn = list.find((p) => p.id === inStock.body.id) ?? inStock.body;
    expect("12_in_stock_selectable", isProductSelectableForSale(freshIn, freshIn.quantity ?? 0));

    console.log(`\nSUMMARY: ${checks.every((c) => c.ok) ? "ALL PASS" : "FAILURES"}`);
    if (!checks.every((c) => c.ok)) process.exitCode = 1;
  } finally {
    const cleanup = await cleanupTracked(tracker, owner.cookie);
    if (cleanup.warnings?.length) console.warn("cleanup warnings:", cleanup.warnings);
    console.log("cleanup:", cleanup);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
