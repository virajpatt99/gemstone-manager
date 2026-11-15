/**
 * Stage 1 — sale invoice snapshot / HSN / refs / GSTIN policy (no DB).
 * Run: npm exec --prefix scripts tsx -- --tsconfig artifacts/jewelry-shop/tsconfig.json scripts/test-sale-invoice-integrity.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  legacySaleMovementRef,
  parseSaleIdFromInvoiceRef,
  formatSaleBusinessRef,
} from "../lib/jewellery-items/src/businessReferences.ts";
import { saleLineProductDisplayName } from "../artifacts/api-server/src/lib/saleItemDisplay.ts";
import {
  SALE_LINE_DEFAULT_HSN,
  SALE_LINE_GST_RATE_PERCENT,
} from "../artifacts/api-server/src/lib/saleCalculation.ts";
import { buildInvoiceHtml, invoiceFromSavedSale, resolveSaleInvoiceNo } from "../artifacts/jewelry-shop/src/lib/gst-invoice.ts";
import { lineItemDisplayName } from "../artifacts/jewelry-shop/src/lib/itemDisplay.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

globalThis.window = { location: { origin: "http://localhost:5173" } };

// --- Invoice reference compatibility (stored numbers; no id-derived MLJ) ---
check("legacy_sale", legacySaleMovementRef(42) === "SALE-000042");
check("parse_sale", parseSaleIdFromInvoiceRef("SALE-000042") === 42);
check("parse_bare", parseSaleIdFromInvoiceRef("42") === 42);
check("parse_mlj_not_sale_id", parseSaleIdFromInvoiceRef("MLJ-028") === null);
check("resolve_null_empty", resolveSaleInvoiceNo({ id: 85 }) === "");
check(
  "format_sale_ref_stored_only",
  formatSaleBusinessRef({ id: 85, invoiceNumber: "MLJ-085" }) === "MLJ-085",
);
check("format_sale_ref_missing_empty", formatSaleBusinessRef({ id: 85 }) === "");

// --- Line display prefers snapshot description ---
check(
  "sale_line_prefers_description",
  saleLineProductDisplayName({
    description: "Bill-time Pendant",
    liveProductName: "Renamed Catalog Pendant",
  }) === "Bill-time Pendant",
);
check(
  "sale_line_falls_back_to_live_when_no_description",
  saleLineProductDisplayName({
    description: null,
    liveProductName: "Live Name",
  }) === "Live Name",
);
check(
  "sale_line_prefers_product_name_snapshot_over_live",
  saleLineProductDisplayName({
    description: null,
    productName: "Snap Name",
    liveProductName: "Live Name",
  }) === "Snap Name",
);
check(
  "sale_line_prefer_snapshot_only_blocks_live",
  saleLineProductDisplayName({
    description: null,
    productName: null,
    liveProductName: "Live Name",
    preferSnapshotOnly: true,
  }) === null,
);
check(
  "lineItemDisplayName_uses_productName_snapshot",
  lineItemDisplayName(
    { productName: "Snapshotted Ring", description: "Snapshotted Ring", itemTypeKey: "gold_ring" },
    "en",
  ) === "Snapshotted Ring",
);

// --- invoiceFromSavedSale: snapshots + HSN ---
const syntheticSale = {
  id: 1001,
  invoiceNumber: "MLJ-042",
  saleDate: "2026-01-15",
  customerId: 7,
  customerName: "Snapshotted Customer",
  customerMobile: "9000000001",
  customerCity: "Veraval",
  customerAddress: "Old Address Lane",
  customerGstin: "24AAAAA0000A1Z5",
  metalRate: "7000",
  gstAmount: "30",
  totalAmount: "1030",
  advancePaid: "1030",
  paymentMethod: "cash",
  soldByName: "Ravi",
  items: [
    {
      productId: 85,
      description: "22K Pendant Snap",
      productName: "22K Pendant Snap",
      pcs: 1,
      grossWeight: "10",
      netWeight: "9.5",
      purity: "22K",
      metalType: "gold",
      metalValue: "900",
      makingChargeAmount: "100",
      taxableValue: "1000",
      gstAmount: "30",
      huid: "HJAKDNY",
      hsnCode: "7113",
      gstRate: "3",
      barcode: "MLJ00000085",
      displayCode: "GR0062",
    },
  ],
};

const inv = invoiceFromSavedSale(syntheticSale, {
  name: "LIVE CHANGED NAME",
  mobile: "9111111111",
  city: "Ahmedabad",
  address: "New Address",
  gstin: "24BBBBB1111B1Z5",
  id: 7,
}, "en");

check("reprint_keeps_snapshotted_customer_name", inv.customer.name === "Snapshotted Customer");
check("reprint_keeps_snapshotted_city", inv.customer.city === "Veraval");
check("reprint_keeps_snapshotted_address", inv.customer.address === "Old Address Lane");
check("reprint_keeps_snapshotted_gstin", inv.customer.gstin === "24AAAAA0000A1Z5");
check("reprint_keeps_line_description", inv.items[0].name === "22K Pendant Snap");
check("reprint_keeps_huid", inv.items[0].huid === "HJAKDNY");
check("reprint_uses_stored_hsn", inv.items[0].hsnCode === "7113");
check("reprint_uses_stored_barcode", inv.items[0].barcode === "MLJ00000085");
check("stored_invoice_no", inv.invoiceNo === "MLJ-042");

const html = buildInvoiceHtml(inv, "en");
check("html_contains_snapshotted_customer", html.includes("Snapshotted Customer"));
check("html_contains_snapshotted_city", html.includes("Veraval"));
check("html_city_slot_does_not_use_address", !html.includes("Old Address Lane"));
check("html_contains_stored_hsn", html.includes("7113"));
check("html_contains_huid", html.includes("HJAKDNY"));
check("html_does_not_use_live_customer_name", !html.includes("LIVE CHANGED NAME"));
check("html_does_not_use_live_customer_city", !html.includes("Ahmedabad"));

// Legacy line without HSN — must not invent 7113 in HTML cell
const legacySale = {
  ...syntheticSale,
  id: 55,
  invoiceNumber: null,
  invoice_number: null,
  items: [
    {
      ...syntheticSale.items[0],
      hsnCode: null,
      barcode: null,
    },
  ],
};
const legacyInv = invoiceFromSavedSale(legacySale, undefined, "en");
check("legacy_hsn_undefined_not_invented", legacyInv.items[0].hsnCode === undefined);
check(
  "legacy_barcode_not_invented_from_product_id",
  legacyInv.items[0].barcode == null || legacyInv.items[0].barcode === "",
);
check(
  "legacy_barcode_not_synthetic_mlj",
  !String(legacyInv.items[0].barcode ?? "").match(/^MLJ0+\d+$/),
);
check(
  "legacy_null_invoice_not_id_derived",
  (legacyInv.invoiceNo === "—" || legacyInv.invoiceNo === "") &&
    !/^MLJ-\d+$/.test(String(legacyInv.invoiceNo)) &&
    !String(legacyInv.invoiceNo).includes("55"),
);
const legacyHtml = buildInvoiceHtml(legacyInv, "en");
// HSN column empty for that row — do not invent id-derived MLJ-055
check(
  "legacy_line_hsn_not_invented_as_7113_in_row",
  !legacyHtml.includes("MLJ-055") &&
    !legacyHtml.includes("MLJ-000055") &&
    legacyInv.items[0].hsnCode === undefined,
);
check(
  "legacy_html_does_not_invent_product_barcode",
  !legacyHtml.includes("MLJ00000085"),
);

check("default_hsn_constant_for_new_sales", SALE_LINE_DEFAULT_HSN === "7113");
check("gst_rate_percent_constant", SALE_LINE_GST_RATE_PERCENT === 3);

// Empty city + address present → invoice city slot stays blank (never substitute address)
const noCitySale = {
  ...syntheticSale,
  id: 56,
  customerCity: null,
  customerAddress: "Street Should Not Print",
};
const noCityInv = invoiceFromSavedSale(noCitySale, { city: null, address: "Street Should Not Print" }, "en");
const noCityHtml = buildInvoiceHtml(noCityInv, "en");
check("empty_city_not_filled_from_address", !noCityHtml.includes("Street Should Not Print"));
check("empty_city_snapshot_stays_empty", !noCityInv.customer.city);

// Legacy empty snapshot + live customer city arg used only as documented fallback
const liveCityFallback = invoiceFromSavedSale(
  { ...syntheticSale, id: 57, customerCity: null, customerName: null },
  { name: "Live Name", city: "Junagadh", address: "Ignored Street" },
  "en",
);
check("live_city_fallback_when_snapshot_empty", liveCityFallback.customer.city === "Junagadh");
check("live_address_not_used_as_city", liveCityFallback.customer.city !== "Ignored Street");

// --- Source policy: no silent customer GSTIN overwrite ---
const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
check(
  "gstin_fill_if_empty_policy",
  salesRoute.includes("customer_gstin_filled_from_sale") && salesRoute.includes("fill_if_empty"),
);
check(
  "gstin_explicit_update_policy",
  salesRoute.includes("updateCustomerGstin") && salesRoute.includes("customer_gstin_updated_from_sale"),
);
check(
  "gstin_no_blind_overwrite",
  !salesRoute.includes("Persist GSTIN on the customer record for reuse (additive; does not invent values)."),
);
check(
  "customer_snapshots_persisted_on_create",
  salesRoute.includes("customerNameSnapshot") && salesRoute.includes("customerCitySnapshot"),
);
check(
  "sale_line_stores_hsn_and_gst_rate",
  salesRoute.includes("hsnCode: lineHsn") && salesRoute.includes("gstRate: String(SALE_LINE_GST_RATE_PERCENT)"),
);
check(
  "create_persists_catalogue_snapshots",
  salesRoute.includes("productName: prod.name || null")
    && salesRoute.includes("category: prod.category")
    && salesRoute.includes("itemTypeKey: prod.itemTypeKey")
    && salesRoute.includes("originType: prod.originType"),
);
check(
  "enrich_uses_customerFieldsForSale",
  salesRoute.includes("customerFieldsForSale"),
);
check(
  "legacy_sale_ref_helper_used",
  salesRoute.includes("legacySaleMovementRef"),
);
check(
  "new_sale_snapshots_product_huid_when_line_omits",
  salesRoute.includes("productHuid") &&
    salesRoute.includes("validateHuidInput(prod.huid)") &&
    salesRoute.includes("lineHuid = enteredHuid ?? productHuid"),
);

// Bill sync must map historical_bills.city → customers.city (not address)
const customersRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/customers.ts"), "utf8");
check(
  "bill_sync_maps_city_to_customers_city",
  customersRoute.includes("city: bill.city?.trim() || null") &&
    !customersRoute.includes("address: bill.city?.trim()"),
);

// getSaleItems must not overlay live product barcode onto empty sale-line snapshots
const saleItemsLib = readFileSync(path.join(root, "artifacts/api-server/src/lib/saleItems.ts"), "utf8");
check(
  "sale_items_no_live_barcode_overlay",
  !saleItemsLib.includes("it.barcode?.trim() || p?.barcode") &&
    !saleItemsLib.includes("it.displayCode?.trim() || p?.displayCode"),
);
check(
  "sale_items_legacy_synth_no_live_barcode",
  saleItemsLib.includes("barcode: null") && saleItemsLib.includes("displayCode: null"),
);

// Invoice city-only policy stays explicit
const gstInvoice = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/gst-invoice.ts"), "utf8");
check(
  "invoice_city_only_never_address_fallback",
  gstInvoice.includes("never fall back to address when city is missing") &&
    gstInvoice.includes("const cityOnly = sale.customer.city"),
);

// WePrint must remain untouched by this stage
const wePrint = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/wePrintLabelsCsvExport.ts"),
  "utf8",
);
check(
  "weprint_csv_untouched_structure",
  wePrint.includes('WEPRINT_CSV_COLUMNS = [') &&
    wePrint.includes('"Brand"') &&
    wePrint.includes('"Barcode"') &&
    wePrint.includes('"QRCode"'),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll sale invoice integrity checks passed");
