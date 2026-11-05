/**
 * E2E: disposable sale + invoice snapshot mapping (presentation layer only).
 * Run: node scripts/e2e-invoice-template.mjs
 */
import {
  api,
  cleanupTracked,
  createProductWithStock,
  createTracker,
  e2eMobile,
  e2eName,
  loginOwner,
  makeExpect,
  track,
} from "./e2e-helpers.mjs";
import { buildInvoiceHtml, invoiceFromSavedSale } from "../artifacts/jewelry-shop/src/lib/gst-invoice.ts";

globalThis.window = { location: { origin: "http://localhost:3000" } };

function computeLine(rate, netWeight, pcs, mcType, mcVal) {
  const net = parseFloat(netWeight);
  const p = Math.max(1, pcs);
  const metalValue = rate * net * p;
  const making = mcType === "fixed" ? mcVal * p : (metalValue * mcVal) / 100;
  const taxable = metalValue + making;
  const gst = taxable * 0.03;
  const round = (v) => Math.round(v * 100) / 100;
  return {
    metalValue: round(metalValue),
    makingChargeAmount: round(making),
    taxableValue: round(taxable),
    gstAmount: round(gst),
    lineTotal: round(taxable + gst),
  };
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();
  const today = new Date().toISOString().split("T")[0];
  const rate = 125000;

  try {
    const customer = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("invoice tpl customer"),
        mobile: e2eMobile("9"),
      }),
    });
    track(tracker, "customers", customer.body?.id);

    const p1 = await createProductWithStock(owner.cookie, {
      name: e2eName("invoice ring A"),
      category: "rings",
      metalType: "gold",
      purity: "22K",
      weight: "10.000",
      grossWeight: "10.500",
      quantity: 3,
    });
    track(tracker, "products", p1.body.id);

    const p2 = await createProductWithStock(owner.cookie, {
      name: e2eName("invoice ring B"),
      category: "rings",
      metalType: "gold",
      purity: "22K",
      weight: "5.000",
      grossWeight: "5.200",
      quantity: 2,
    });
    track(tracker, "products", p2.body.id);

    const line1 = computeLine(rate, "10.000", 1, "fixed", 500);
    const line2 = computeLine(rate, "5.000", 2, "percentage", 5);
    const subtotal = line1.taxableValue + line2.taxableValue;
    const gst = line1.gstAmount + line2.gstAmount;
    const total = Math.round((subtotal + gst) * 100) / 100;
    const advancePaid = Math.round(total * 0.4 * 100) / 100;

    const saleRes = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: customer.body.id,
        saleDate: today,
        totalAmount: total,
        advancePaid,
        paymentMethod: "upi",
        metalRate: rate,
        gstAmount: gst,
        items: [
          {
            productId: p1.body.id,
            pcs: 1,
            netWeight: "10.000",
            grossWeight: "10.500",
            purity: "22K",
            metalType: "gold",
            makingChargeType: "fixed",
            makingChargeValue: "500",
            ...line1,
          },
          {
            productId: p2.body.id,
            pcs: 2,
            netWeight: "5.000",
            grossWeight: "5.200",
            purity: "22K",
            metalType: "gold",
            makingChargeType: "percentage",
            makingChargeValue: "5",
            ...line2,
          },
        ],
      }),
    });
    expect("sale_created", saleRes.status === 201, saleRes.status);
    track(tracker, "sales", saleRes.body?.id);

    const saleGet = await api(`/sales/${saleRes.body.id}`, owner.cookie);
    const invSnap = invoiceFromSavedSale(saleGet.body, undefined, "en");
    const html = buildInvoiceHtml(invSnap, "en");

    expect("invoice_no", html.includes(`MLJ-${String(saleRes.body.id).padStart(6, "0")}`));
    expect("customer_in_html", html.includes(customer.body.name));
    expect("product_one", html.includes(p1.body.name));
    expect("product_two", html.includes(p2.body.name));
    expect("pcs_two", html.includes(">2<"));
    const cgst = (gst / 2).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    expect("gst_in_totals", html.includes(cgst));
    expect("total_amount", html.includes(total.toLocaleString("en-IN", { minimumFractionDigits: 2 })));
    expect("advance_paid", html.includes(advancePaid.toLocaleString("en-IN", { minimumFractionDigits: 2 })));
    expect("no_front_jpg", !html.includes("invoices/invoice-front.jpg"));
    expect("html_front_template", html.includes("inv-doc") && html.includes('data-invoice-field="invoice-number"'));
    expect("html_back_page", html.includes("inv-back-doc") && !html.includes("invoices/invoice-back.jpg"));
    expect("mlj_logo", html.includes("mlj-logo-transparent.png") || html.includes("logo.jpeg"));
    expect("back_gujarati", html.includes("વેચાણ બિલ માટેના નિયમો અને શરતો"));
    expect("two_pages", (html.match(/class="invoice-page/g) ?? []).length === 2);
    expect("tcs_field", html.includes('data-invoice-field="tcs"') && html.includes(">-<"));
    expect("sales_person", invSnap.salesPerson != null && invSnap.salesPerson.length > 0);
    expect("payment_status", invSnap.paymentStatus === "Partial");

    // Multi-item continuation: create 11 lightweight products is heavy; verify planner via HTML generator
    const manyItems = Array.from({ length: 11 }, (_, i) => ({
      name: `Bulk ${i + 1}`,
      pcs: 1,
      grossWeight: "1.000",
      netWeight: "1.000",
      metalValue: 1000,
      makingChargeAmount: 0,
      taxableValue: 1000,
      gstAmount: 30,
    }));
    const manySnap = {
      ...invSnap,
      items: manyItems,
      subtotal: 11000,
      gst: 330,
      total: 11330,
      advancePaid: 0,
      remaining: 11330,
    };
    const manyHtml = buildInvoiceHtml(manySnap, "en");
    expect("continuation_three_pages", (manyHtml.match(/class="invoice-page/g) ?? []).length === 3);
    expect("continued_label", manyHtml.includes("Continued"));

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\nE2E invoice template: ${checks.length - failed}/${checks.length} passed`);
    if (failed) process.exitCode = 1;
  } finally {
    await cleanupTracked(tracker, owner.cookie);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
