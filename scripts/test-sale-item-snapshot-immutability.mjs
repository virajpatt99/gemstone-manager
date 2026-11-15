/**
 * Regression: bill-time sale_items snapshots must not follow later catalogue edits.
 * Run: node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-sale-item-snapshot-immutability.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  saleLineProductDisplayName,
  saleItemHasCatalogueSnapshot,
} from "../artifacts/api-server/src/lib/saleItemDisplay.ts";
import { invoiceFromSavedSale, buildInvoiceHtml } from "../artifacts/jewelry-shop/src/lib/gst-invoice.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

globalThis.window = { location: { origin: "http://localhost:5173" } };

// --- Pure display: catalogue rename must not win over snapshots ---
check(
  "weight_display_uses_line_snapshot_not_live",
  saleLineProductDisplayName({
    description: "22K Ring · sold 8.20g",
    productName: "22K Ring",
    liveProductName: "Renamed Ring After Sale",
    preferSnapshotOnly: true,
  }) === "22K Ring · sold 8.20g",
);

check(
  "prefer_snapshot_only_blocks_live_fallback",
  saleLineProductDisplayName({
    description: null,
    productName: null,
    liveProductName: "Live Catalogue Name",
    preferSnapshotOnly: true,
  }) === null,
);

check(
  "has_catalogue_snapshot_when_product_name_set",
  saleItemHasCatalogueSnapshot({ productName: "Pendant", description: null }) === true,
);

check(
  "has_catalogue_snapshot_when_description_set",
  saleItemHasCatalogueSnapshot({ productName: null, description: "Bill Pendant" }) === true,
);

check(
  "legacy_line_without_snap_flags_false",
  saleItemHasCatalogueSnapshot({
    productName: null,
    description: null,
    category: null,
    itemTypeKey: null,
    originType: null,
  }) === false,
);

// --- Invoice + sold list identity from the same saved line ---
const savedLine = {
  productId: 501,
  productName: "Bill-time Chain",
  description: "Bill-time Chain",
  productCategory: "gold_chain",
  category: "gold_chain",
  pcs: 1,
  grossWeight: "12.40",
  netWeight: "12.10",
  purity: "22K",
  metalType: "gold",
  metalValue: "85000",
  makingChargeType: "percent",
  makingChargeValue: "12",
  makingChargeAmount: "10200",
  taxableValue: "95200",
  gstAmount: "2856",
  lineTotal: "98056",
  hsnCode: "7113",
  gstRate: "3",
};

const sale = {
  id: 2001,
  invoiceNumber: "MLJ-2001",
  saleDate: "2026-03-01",
  customerName: "Snapshot Customer",
  customerMobile: "9000000099",
  customerCity: "Veraval",
  metalRate: "7000",
  gstAmount: "2856",
  totalAmount: "98056",
  advancePaid: "98056",
  paymentMethod: "cash",
  soldByName: "Staff",
  items: [savedLine],
};

const inv = invoiceFromSavedSale(sale, undefined, "en");
check("invoice_uses_bill_time_name", inv.items[0].name === "Bill-time Chain");
check(
  "invoice_uses_bill_time_net_weight",
  Number(inv.items[0].netWeight) === 12.1 || String(inv.items[0].netWeight) === "12.10",
  `got ${inv.items[0].netWeight}`,
);
check(
  "invoice_uses_bill_time_making",
  Number(inv.items[0].makingChargeAmount) === 10200,
  `got ${inv.items[0].makingChargeAmount}`,
);

const html = buildInvoiceHtml(inv, "en");
check("invoice_html_has_snapshot_name", html.includes("Bill-time Chain"));
check("invoice_html_has_snapshot_weight", html.includes("12.10") || html.includes("12.1"));
check("sold_list_and_invoice_same_name", savedLine.productName === inv.items[0].name);

// Simulate post-sale catalogue edit — display helpers must ignore live values when snapshotted
const afterCatalogueEdit = {
  ...savedLine,
  // live product would now say:
  liveName: "Edited Catalogue Chain",
  liveNetWeight: "99.99",
  liveMaking: "1",
};
check(
  "post_edit_display_keeps_snapshot_name",
  saleLineProductDisplayName({
    description: afterCatalogueEdit.description,
    productName: afterCatalogueEdit.productName,
    liveProductName: afterCatalogueEdit.liveName,
    preferSnapshotOnly: true,
  }) === "Bill-time Chain",
);

// --- Source contracts: create path persists catalogue snapshots ---
const salesRoute = fs.readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
check(
  "create_sale_persists_product_name_snapshot",
  salesRoute.includes("productName: prod.name || null")
    && salesRoute.includes("category: prod.category")
    && salesRoute.includes("itemTypeKey: prod.itemTypeKey")
    && salesRoute.includes("originType: prod.originType"),
);
check(
  "create_sale_persists_bill_weights",
  salesRoute.includes("grossWeight: it.grossWeight != null ? String(it.grossWeight)")
    && salesRoute.includes("netWeight: it.netWeight != null ? String(it.netWeight)"),
);
check(
  "create_sale_persists_making_from_computed",
  salesRoute.includes("makingChargeAmount: String(computed.makingChargeAmount)"),
);

const saleItemsLib = fs.readFileSync(path.join(root, "artifacts/api-server/src/lib/saleItems.ts"), "utf8");
check(
  "getSaleItems_skips_live_join_when_snapshotted",
  saleItemsLib.includes("saleItemHasCatalogueSnapshot")
    && saleItemsLib.includes("if (!hasSnap)")
    && saleItemsLib.includes("preferSnapshotOnly: hasSnap"),
);

const schema = fs.readFileSync(path.join(root, "lib/db/src/schema/sales.ts"), "utf8");
check(
  "schema_has_catalogue_snapshot_columns",
  schema.includes('productName: text("product_name")')
    && schema.includes('category: text("category")')
    && schema.includes('itemTypeKey: text("item_type_key")')
    && schema.includes('originType: text("origin_type")'),
);

const startup = fs.readFileSync(path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"), "utf8");
check(
  "startup_schema_adds_snapshot_columns",
  startup.includes("step_189")
    && startup.includes("sale_items ADD COLUMN IF NOT EXISTS product_name")
    && startup.includes("step_192"),
);

const reportStats = fs.readFileSync(path.join(root, "artifacts/api-server/src/lib/reportStats.ts"), "utf8");
check(
  "reports_prefer_si_product_name_over_live",
  reportStats.includes("NULLIF(TRIM(COALESCE(si.product_name, '')), '')")
    && reportStats.includes("NULLIF(TRIM(COALESCE(si.description, '')), '')"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll sale-item snapshot immutability checks passed");
