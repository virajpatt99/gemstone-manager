/**
 * Bill-only products, catalog visibility, custom order statuses (no DB).
 */
import {
  isInventoryCatalogProduct,
  isBillOnlyProduct,
} from "../lib/jewellery-items/src/inventoryCatalog.ts";
// (direct path — avoid jewellery-items barrel in plain node)
import { productNeedsStockBeforeSale } from "../artifacts/jewelry-shop/src/lib/saleStockIntake.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const inv = { id: 1, name: "Ring", quantity: 2, status: "in_stock" };
const bill = { id: 2, name: "Custom line", quantity: 1, status: "bill_only", origin_type: "bill_only" };
const custom = { id: 3, name: "Order piece", quantity: 0, origin_type: "custom_order" };

check("inventory_catalog", isInventoryCatalogProduct(inv));
check("bill_only_hidden", !isInventoryCatalogProduct(bill));
check("custom_order_hidden", !isInventoryCatalogProduct(custom));
check("is_bill_only", isBillOnlyProduct(bill));
check("bill_only_no_stock_intake", !productNeedsStockBeforeSale(bill));
check("inventory_needs_stock_when_zero", productNeedsStockBeforeSale({ ...inv, quantity: 0 }));

check("sale_selection_filters_non_inventory", readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/saleProductSelection.ts"), "utf8").includes("isInventoryCatalogProduct"));

const startup = readFileSync(path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"), "utf8");
check("schema_custom_orders_step", startup.includes("step_112") && startup.includes("custom_orders"));
check(
  "schema_custom_orders_sale_link_index",
  startup.includes("custom_orders_sale_id_unique")
    && startup.includes("DROP INDEX IF EXISTS custom_orders_sale_id_unique")
    && startup.includes("custom_orders_sale_id_idx"),
);

const sheet = readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/SaleAddProductSheet.tsx"), "utf8");
check("customised_product_mode", sheet.includes('"customisedProduct"'));
check("custom_order_api_on_sheet", sheet.includes("/api/custom-orders"));
check("modal_footer_above_nav", sheet.includes("MODAL_FOOTER_ABOVE_NAV_CLASS"));

const detail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/detail.tsx"), "utf8");
check("sale_detail_tabular_nums", detail.includes("tabular-nums"));

const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
check("sale_create_skips_bill_only_ledger", salesRoute.includes('row.origin_type === "bill_only"'));
check("sale_custom_order_link", salesRoute.includes("customOrderId"));

const dashboard = readFileSync(path.join(root, "artifacts/api-server/src/routes/dashboard.ts"), "utf8");
check("dashboard_low_stock_uses_catalog_filter", dashboard.includes("lowStockAlertWhere"));
const inventoryStock = readFileSync(path.join(root, "artifacts/api-server/src/lib/inventoryStock.ts"), "utf8");
check("low_stock_excludes_non_inventory_origin", inventoryStock.includes("NON_INVENTORY_ORIGIN_TYPES"));
check("low_stock_in_stock_only", inventoryStock.includes('"in_stock"'));

const orderDetail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/detail.tsx"), "utf8");
check("custom_order_fulfil_button", orderDetail.includes("customOrderId="));
check("custom_order_detail_sale_link", orderDetail.includes("order.saleId"));

const orderList = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/index.tsx"), "utf8");
check("custom_order_list_shows_linked_sale", orderList.includes("o.saleId"));

const i18n = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/i18n.ts"), "utf8");
check("custom_product_photo_label", i18n.includes('customProductPhoto: "Add product photo"'));

const newSale = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
check("new_sale_custom_order_param", newSale.includes("customOrderId"));
check("new_sale_billable_order_search", newSale.includes('billableOnly: "1"') && newSale.includes("customOrderFindExisting"));
check("new_sale_reuse_existing_order", newSale.includes("selectExistingCustomOrder") && newSale.includes("setFulfilmentOrderId"));
check("new_sale_reuse_banner", newSale.includes("customOrderReuseSelected"));
check("custom_order_owner_remove_draft", orderDetail.includes("canRemoveDraft") && orderDetail.includes("askDelete"));
check("custom_order_remove_uses_delete_api", orderDetail.includes('method: "DELETE"'));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll bill / custom-order checks passed");
