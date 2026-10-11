/**
 * Focused checks for UI polish (dashboard label, avatar helper, sales layout, reports table).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pickUserAvatarUrl, resolveAvatarDisplaySrc } from "../artifacts/jewelry-shop/src/lib/userAvatar.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const indexHtml = readFileSync(path.join(root, "artifacts/jewelry-shop/index.html"), "utf8");
const indexCss = readFileSync(path.join(root, "artifacts/jewelry-shop/src/index.css"), "utf8");
const dashboard = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/dashboard.tsx"), "utf8");
const salesNew = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
const profile = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/profile.tsx"), "utf8");
const reports = readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/InventoryReportsPanel.tsx"), "utf8");
const i18n = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/i18n.ts"), "utf8");
const wePrint = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/wePrintLabelsCsvExport.ts"), "utf8");

check("html_dark_class", indexHtml.includes('class="dark"'));
check("luxury_mlj_utilities", indexCss.includes(".mlj-gold-cta") && indexCss.includes(".mlj-card"));
check(
  "mlj_ambient_background_system",
  indexCss.includes(".mlj-ambient-app-bokeh") &&
    indexCss.includes(".mlj-ambient-login-base") &&
    readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/MljAmbientBackground.tsx"), "utf8").includes(
      "MljAppAmbient",
    ),
);
check("mlj_showroom_ornament_asset", readFileSync(path.join(root, "artifacts/jewelry-shop/public/mlj-showroom-ornament.svg"), "utf8").includes("<svg"));
check(
  "mlj_jewellery_motif_asset",
  readFileSync(path.join(root, "artifacts/jewelry-shop/public/mlj-jewellery-motif.svg"), "utf8").includes("<svg"),
);
check(
  "app_layout_ambient",
  readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/AppLayout.tsx"), "utf8").includes("MljAmbientBackground"),
);
check("mlj_overlay_surfaces", indexCss.includes(".mlj-overlay-surface") && indexCss.includes(".mlj-glass-bar"));
check("dashboard_create_bill_label", dashboard.includes('t("createBill")') && !dashboard.includes('label: t("newSale")'));
check("dashboard_gold_cta", dashboard.includes("mlj-gold-cta"));
const productsIndex = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/products/index.tsx"), "utf8");
const salesIndex = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/index.tsx"), "utf8");
check("products_mlj_page_shell", productsIndex.includes("MljPageShell"));
check("sales_mlj_page_shell", salesIndex.includes("MljPageShell"));
check("mlj_page_layout_module", readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/MljPageLayout.tsx"), "utf8").includes("mlj-display"));
check("i18n_create_bill_en", i18n.includes('createBill: "Create a Bill"'));
check(
  "sales_metal_rate_after_line_items",
  salesNew.includes("Metal rate — below product selection") &&
    salesNew.indexOf("addAnotherProduct") < salesNew.indexOf("Metal rate — below product selection"),
);
check("profile_avatar_upload_credentials", profile.includes('credentials: "include"') && profile.includes("upload-avatar"));
check("reports_stock_movements_column_priority", reports.includes('"stock-movements"') && reports.includes("created_at"));
check("reports_mobile_min_width", reports.includes("min-w-[640px]"));
check("weprint_csv_untouched", wePrint.includes("WEPRINT_CSV_COLUMNS") && wePrint.includes("buildLabelTagContent"));
check("i18n_inventory_column_helper", i18n.includes("export function inventoryColumnLabel"));
check("lang_context_en_fallback", readFileSync(path.join(root, "artifacts/jewelry-shop/src/contexts/LangContext.tsx"), "utf8").includes('translate("en", key)'));

check("avatar_snake_case", pickUserAvatarUrl({ avatar_url: "/api/storage/x" }) === "/api/storage/x");
check("avatar_cache_bust", resolveAvatarDisplaySrc("/a.png", 5)?.includes("v=5"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll UI polish checks passed");
