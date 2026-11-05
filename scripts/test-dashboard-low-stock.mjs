/**
 * Dashboard inventory-alerts + Products KPI eligibility (no DB).
 */
import {
  isInventoryCatalogProduct,
  productMatchesLowStockAlert,
} from "../lib/jewellery-items/src/inventoryCatalog.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check(
  "fensi_sold_excluded",
  !productMatchesLowStockAlert({
    id: 1597,
    name: "Fensi Soniyo",
    quantity: 0,
    status: "sold",
    origin_type: null,
  }),
);
check(
  "in_stock_low_qty_eligible",
  productMatchesLowStockAlert({
    quantity: 1,
    status: "in_stock",
    origin_type: null,
    original_stocked_quantity: 10,
  }),
);
check(
  "in_stock_low_qty_small_original_never",
  !productMatchesLowStockAlert({
    quantity: 1,
    status: "in_stock",
    origin_type: null,
    original_stocked_quantity: 2,
  }),
);
check(
  "in_stock_zero_not_low_stock",
  !productMatchesLowStockAlert({
    quantity: 0,
    status: "in_stock",
    origin_type: null,
    original_stocked_quantity: 10,
  }),
);
check(
  "bill_only_excluded",
  !productMatchesLowStockAlert({ quantity: 1, status: "bill_only", origin_type: "bill_only" }),
);
check(
  "custom_order_excluded",
  !productMatchesLowStockAlert({ quantity: 0, status: "in_stock", origin_type: "custom_order" }),
);

check("catalog_null_origin", isInventoryCatalogProduct({ origin_type: null }));
check("catalog_undefined_origin", isInventoryCatalogProduct({}));
check("catalog_empty_string_origin", isInventoryCatalogProduct({ origin_type: "" }));
check("catalog_excludes_bill_only", !isInventoryCatalogProduct({ origin_type: "bill_only" }));
check("catalog_excludes_custom_order", !isInventoryCatalogProduct({ originType: "custom_order" }));
check("catalog_includes_purchase", isInventoryCatalogProduct({ origin_type: "purchase" }));
check("catalog_includes_null_as_stock", isInventoryCatalogProduct({ origin_type: null }));

const stockLib = readFileSync(path.join(root, "artifacts/api-server/src/lib/inventoryStock.ts"), "utf8");
check(
  "sql_catalog_where_matches_non_inventory_set",
  stockLib.includes("inventoryCatalogWhere")
    && stockLib.includes("NON_INVENTORY_ORIGIN_TYPES")
    && stockLib.includes("isNull(productsTable.originType)")
    && stockLib.includes("notInArray(productsTable.originType"),
);

const dashboard = readFileSync(path.join(root, "artifacts/api-server/src/routes/dashboard.ts"), "utf8");
check("api_uses_low_stock_where", dashboard.includes("lowStockAlertWhere()"));
check("api_products_kpi_uses_catalog_where", dashboard.includes("inventoryCatalogWhere()"));
check("api_category_counts_use_catalog_where", dashboard.includes("catalogWhere") && dashboard.includes("groupBy(productsTable.category)"));
check(
  "api_products_kpi_not_raw_table_count",
  !/select\(\{\s*count:\s*count\(\)\s*\}\)\.from\(productsTable\);/.test(dashboard.replace(/\s+/g, "")),
);

const productsRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/products.ts"), "utf8");
check("products_list_filters_catalog", productsRoute.includes("isInventoryCatalogProduct"));
check(
  "catalog_where_excludes_non_inventory",
  stockLib.includes("inventoryCatalogWhere") && stockLib.includes("NON_INVENTORY_ORIGIN_TYPES"),
);

const dashboardUi = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/dashboard.tsx"), "utf8");
check("ui_filters_inventory_alerts", dashboardUi.includes("productMatchesLowStockAlert"));

const i18n = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/i18n.ts"), "utf8");
check("sale_button_customised_label", /saleCustomisedProductShort:\s*"Customised"/.test(i18n));
check("sale_button_inventory_label", /saleCreateInventoryProductShort:\s*"Inventory"/.test(i18n));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll dashboard low-stock checks passed");
