/**
 * Unit checks for custom GST invoice HTML template (no DB).
 * Run (Node 22+ strip-types + tiny local resolve hook — no app code changes):
 *   node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-gst-invoice-template.mjs
 */
import {
  buildInvoiceHtml,
  formatSaleInvoiceWithBook,
  invoiceFromSavedSale,
} from "../artifacts/jewelry-shop/src/lib/gst-invoice.ts";
import {
  planFrontPages,
  ROWS_PER_PAGE,
  derivePaymentStatus,
} from "../artifacts/jewelry-shop/src/lib/invoice-template-layout.ts";

globalThis.window = { location: { origin: "http://localhost:5173" } };

function item(i, overrides = {}) {
  return {
    name: `Product ${i}`,
    purity: "22K",
    metalType: "gold",
    pcs: i === 2 ? 2 : 1,
    grossWeight: "10.500",
    netWeight: "10.000",
    metalRate: 125000,
    metalValue: 1250000 * (i === 2 ? 2 : 1) * 0.08,
    makingChargeAmount: 500 * (i === 2 ? 2 : 1),
    taxableValue: 1250000 * (i === 2 ? 2 : 1) * 0.08 + 500 * (i === 2 ? 2 : 1),
    gstAmount: 0,
    barcode: `MLJ0000000${i}`,
    ...overrides,
  };
}

function snapshot(itemCount = 2) {
  const items = Array.from({ length: itemCount }, (_, idx) => item(idx + 1));
  const subtotal = items.reduce((a, it) => a + it.taxableValue, 0);
  const gst = Math.round(subtotal * 0.03 * 100) / 100;
  const total = Math.round((subtotal + gst) * 100) / 100;
  return {
    invoiceNo: "MLJ-000042",
    date: "2026-09-24",
    customer: {
      name: "Test Customer",
      mobile: "9876543210",
      address: "Customer Street 12",
      city: "Veraval",
      customerId: 99,
    },
    items,
    metalRate: 125000,
    subtotal,
    gst,
    total,
    advancePaid: 1000,
    remaining: Math.max(0, total - 1000),
    paymentMethod: "cash",
    salesPerson: "Ravi",
  };
}

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const snap2 = snapshot(2);
const html2 = buildInvoiceHtml(snap2, "en");
check("no_front_jpg", !html2.includes("invoices/invoice-front.jpg"));
check("no_back_jpg", !html2.includes("invoices/invoice-back.jpg"));
check("html_back_page", html2.includes("inv-back-doc") && html2.includes("invoice-page-back"));
check("front_uses_transparent_logo", html2.includes("mlj-logo-transparent.png") && html2.includes("inv-mlj-logo"));
check("back_uses_transparent_logo", html2.includes("mlj-logo-transparent.png") && html2.includes("inv-back-logo"));
check("no_fabric_plate_logo_on_invoice", !html2.includes("logo.jpeg"));
check("front_header_keeps_approved_shop_name", html2.includes("inv-shop-name") && html2.includes("MAVJIBHAI LAXMANBHAI"));
check("front_header_three_column_grid", html2.includes("grid-template-columns: 24mm 1fr 22mm") || html2.includes("grid-template-columns: 32mm 1fr 28mm"));
check(
  "back_keeps_tagline_without_name_heading",
  html2.includes("TRUSTED TRADITION | TIMELESS BEAUTY") &&
    !html2.includes("inv-back-shop-name") &&
    !/<div class="inv-back-shop-name">/.test(html2),
);
check(
  "back_tagline_tighter_letter_spacing",
  /\.inv-back-tagline\s*\{[^}]*letter-spacing:\s*0\.04em/s.test(html2),
);
check("invoice_no", html2.includes("MLJ-000042"));
check("invoice_no_field", html2.includes('data-invoice-field="invoice-number"'));
check("customer_name", html2.includes("Test Customer"));
check("customer_name_field", html2.includes('data-invoice-field="customer-name"'));
check("customer_city_shown", html2.includes("Veraval"));
check("customer_city_label", html2.includes("City"));
check("customer_address_not_substituted", !html2.includes("Customer Street 12"));
check("product_rows", (html2.match(/Product 1/g) ?? []).length >= 1);
check("product_two", html2.includes("Product 2"));
check("barcode_col", html2.includes("MLJ00000001"));
check("barcode_field", html2.includes('data-invoice-field="item-barcode"'));
check("pcs_two", html2.includes(">2<"));
check("tcs_dash", html2.includes('data-invoice-field="tcs"') && html2.includes(">-<"));
check("html_front_template", html2.includes("inv-doc") && html2.includes("inv-items"));
check("info_table_grid", html2.includes("inv-info-table"));
check("tax_table_grid", html2.includes("inv-tax-table") && html2.includes(">Tax<") && html2.includes(">Rate<"));
check("footer_anchored", html2.includes("inv-main") && html2.includes('class="inv-footer"'));
check("a4_fill_layout", html2.includes("inv-body-fill") && html2.includes("height: 297mm") && html2.includes("padding: 5mm"));
check("table_spacer", html2.includes("inv-row-spacer"));
check("fixed_table_layout", html2.includes("table-layout: fixed"));
check("bis_logo", html2.includes("bis-logo.png"));
check("state_removed", !html2.includes('data-invoice-field="invoice-state"'));
check("order_id_removed", !html2.includes('data-invoice-field="order-id"'));
check("customer_state_removed", !html2.includes('data-invoice-field="customer-state"'));
check("payment_ref_label", html2.includes("Payment Ref. No."));
check("for_text_removed", !html2.includes(">For :<") && !html2.includes(">For:<"));
check("taxable_value_label", html2.includes("Taxable Value") && !html2.includes("Taxable&lt;br&gt;Value"));
check("mlj_logo_css_controlled", !html2.includes('class="inv-mlj-logo"') || !html2.match(/inv-mlj-logo[^>]*width="/));
check("bis_logo_css_controlled", !html2.includes('class="inv-bis"') || !html2.match(/inv-bis[^>]*width="/));
check("print_safe_inset", html2.includes("padding: 5mm") && html2.includes("width: 100%") && html2.includes("height: 100%"));
// Wide MLJ mark: print 44×24mm, screen 36×20mm (not square — matches new logo aspect).
check("print_mlj_logo_css", html2.includes("width: 30mm") && html2.includes("height: 30mm"));
check("print_bis_logo_css", html2.includes("width: 26mm") && html2.includes("height: 26mm"));
check("screen_mlj_logo_css", html2.includes("width: 22mm") && html2.includes("height: 22mm"));
check("back_gujarati_terms", html2.includes("શરતો અને નિયમો"));
check("back_term_1", html2.includes("ગ્રાહકે બિલ લેતી વખતે બિલમાં દર્શાવેલ વિગતો"));
check("back_term_10", html2.includes("કોઈપણ વિવાદ માટે લાગુ પડતા કાયદા મુજબ કાર્યવાહી કરવામાં આવશે."));
check("back_ten_terms", (html2.match(/<li><span class="inv-back-num">/g) ?? []).length === 10);
check("back_gujarati_font", html2.includes("inv-back-gu"));
check("back_bank_details", html2.includes("3644170162") && html2.includes("HDFC0008556"));
check("back_visit_again", html2.includes("Visit Again"));
check("two_pages_normal", (html2.match(/class="invoice-page/g) ?? []).length === 2);
check("page_break_css", html2.includes("@page { size: A4 portrait; margin: 0; }"));
check("back_page_break", html2.includes("invoice-page-back") && html2.includes("page-break-before: always"));
check("print_color_adjust", html2.includes("print-color-adjust: exact"));
check("a4_width", html2.includes("width: 210mm"));

const longName =
  "22K Gold Diamond Designer Finger Ring With Premium Stone And Handcrafted Filigree Detailing";
const snapLong = snapshot(1);
snapLong.items[0].name = longName;
const htmlLong = buildInvoiceHtml(snapLong, "en");
check("long_name_present", htmlLong.includes(longName));
check("long_name_not_appended_huid", !htmlLong.includes("· HUID"));
check("long_name_wraps", htmlLong.includes("overflow-wrap: anywhere") || htmlLong.includes("word-break: break-word"));
check("long_name_no_stretch", htmlLong.includes("table-layout: fixed"));

const snap12 = snapshot(12);
const html12 = buildInvoiceHtml(snap12, "en");
check("twelve_item_pages", (html12.match(/class="invoice-page/g) ?? []).length === 3);
check("continued_banner", html12.includes("Continued"));
check("back_on_final_page", html12.includes("invoice-page-back"));

check("plan_single_page", planFrontPages(snap2.items).length === 1);
check("plan_two_front_pages", planFrontPages(snap12.items).length === 2);
check("rows_per_page", ROWS_PER_PAGE === 10);
check("payment_status_partial", derivePaymentStatus({ total: 1000, advancePaid: 400, remaining: 600 }) === "Partial");

const snapHuid = snapshot(2);
snapHuid.items[0].huid = "AB12CD";
snapHuid.items[0].name = "Pendant";
snapHuid.items[1].huid = "XY99ZZ";
snapHuid.items[1].name = "Custom Ring Order";
const htmlHuid = buildInvoiceHtml(snapHuid, "en");
check("invoice_huid_label", htmlHuid.includes("HUID:"));
check("invoice_huid_line1", htmlHuid.includes("1: AB12CD (Pendant)"));
check("invoice_huid_line2", htmlHuid.includes("2: XY99ZZ (Custom Ring Order)"));
check("invoice_huid_not_in_description", !htmlHuid.includes("· HUID"));
check("invoice_locality_gu", htmlHuid.includes("(મેઘપુર વાળા)"));
check("invoice_locality_not_old_vada", !htmlHuid.includes("(મેઘપુર વાડા)"));
check("invoice_locality_not_vada_misspelling", !htmlHuid.includes("(મેઘપુર વડા)"));

const snapHuidPartial = snapshot(2);
snapHuidPartial.items[0].huid = "ONLYONE";
snapHuidPartial.items[0].name = "Bangle";
snapHuidPartial.items[1].huid = "";
const htmlHuidPartial = buildInvoiceHtml(snapHuidPartial, "en");
check("invoice_huid_partial_one", htmlHuidPartial.includes("1: ONLYONE (Bangle)"));
check("invoice_huid_partial_no_blank_two", !htmlHuidPartial.includes("2:"));

const snapHuidLong = snapshot(1);
snapHuidLong.items[0].huid = "HJAKDNY";
snapHuidLong.items[0].name =
  "22K Gold Diamond Designer Finger Ring With Premium Stone And Handcrafted Filigree Detailing";
const htmlHuidLong = buildInvoiceHtml(snapHuidLong, "en");
check(
  "invoice_huid_truncates_long_product_label",
  htmlHuidLong.includes("1: HJAKDNY (") &&
    htmlHuidLong.includes("…)") &&
    !htmlHuidLong.includes("· HUID"),
);
check(
  "invoice_huid_full_name_still_in_table",
  htmlHuidLong.includes(snapHuidLong.items[0].name),
);

const snapNoHuid = snapshot(1);
const htmlNoHuid = buildInvoiceHtml(snapNoHuid, "en");
check("invoice_huid_omitted_when_empty", !htmlNoHuid.includes('data-invoice-field="line-huids"'));

const snapCityMissing = snapshot(1);
snapCityMissing.customer.city = null;
snapCityMissing.customer.address = "Should Never Appear";
const htmlNoCity = buildInvoiceHtml(snapCityMissing, "en");
check("invoice_missing_city_blank", !htmlNoCity.includes("Should Never Appear"));

const bookSale = invoiceFromSavedSale({
  id: 9,
  invoiceNumber: "MLJ-031",
  invoiceBook: "gold",
  saleDate: "2026-11-05",
  totalAmount: "1000",
  advancePaid: "0",
  gstAmount: "0",
  customerName: "Book Customer",
  items: [
    {
      productName: "Ring",
      metalType: "gold",
      pcs: 1,
      netWeight: "1",
      metalValue: "970",
      makingChargeAmount: "0",
      taxableValue: "970",
      gstAmount: "30",
      metalRate: "1000",
    },
  ],
});
check(
  "invoice_book_heading_helper",
  formatSaleInvoiceWithBook({ invoiceNumber: "MLJ-031", invoiceBook: "gold" }) === "Gold · MLJ-031"
    && formatSaleInvoiceWithBook({ invoiceNumber: "MLJ-043", invoiceBook: "silver" }) === "Silver · MLJ-043",
);
check("invoice_from_sale_includes_book", bookSale.invoiceNo === "Gold · MLJ-031");
const htmlBook = buildInvoiceHtml(bookSale, "en");
check("gst_html_shows_gold_beside_number", htmlBook.includes("Gold · MLJ-031"));
check("gst_html_keeps_mlj_format", htmlBook.includes("MLJ-031"));

if (failed) {
  process.exitCode = 1;
  console.error(`\n${failed} check(s) failed`);
} else {
  console.log("\nAll gst-invoice template checks passed");
}
