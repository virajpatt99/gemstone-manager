/**
 * E2E: I6 payment transaction + idempotency hardening.
 * Run: node scripts/e2e-payment-safety.mjs
 */
import { api, cleanupTracked, createTracker, e2eBarcode, e2eMobile, e2eName, loginOwner, makeExpect, track, createProductWithStock } from "./e2e-helpers.mjs";

const rate = 125000;
const today = new Date().toISOString().split("T")[0];
const round = (v) => Math.round(v * 100) / 100;

function buildSaleItem(productId, netWeight = "0.12") {
  const metalValue = rate * parseFloat(netWeight);
  const making = metalValue * 0.2;
  const taxable = metalValue + making;
  const gst = taxable * 0.03;
  const lineTotal = round(taxable + gst);
  return {
    productId,
    pcs: 1,
    netWeight,
    grossWeight: netWeight,
    purity: "22K",
    metalType: "gold",
    makingChargeType: "percentage",
    makingChargeValue: "20",
    metalValue: round(metalValue),
    makingChargeAmount: round(making),
    taxableValue: round(taxable),
    gstAmount: round(gst),
    lineTotal,
  };
}

function purchaseLine(overrides = {}) {
  const net = overrides.net ?? 0.1;
  const rateVal = overrides.rate ?? 65000;
  const metalValue = rateVal * net;
  return {
    intakeType: "material",
    metalType: "gold",
    purity: "22K",
    pcs: 1,
    netWeight: String(net),
    metalRate: String(rateVal),
    metalValue,
    makingChargeType: "fixed",
    makingChargeValue: "0",
    makingChargeAmount: 0,
    gstAmount: 0,
    lineTotal: metalValue,
    description: overrides.description ?? e2eName("Pay Safety Material"),
    item_type_key: "jhumka",
  };
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  try {
    const line = purchaseLine();
    const purchase = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Pay Safety Supplier"),
        supplierMobile: e2eMobile("3"),
        totalAmount: line.lineTotal,
        amountPaid: 0,
        items: [line],
      }),
    });
    track(tracker, "purchases", purchase.body?.id);
    expect("purchase_created_partial", purchase.status === 201);

    const purchaseId = purchase.body.id;
    const remaining = round(parseFloat(purchase.body.total_amount ?? purchase.body.totalAmount));
    const [pPay1, pPay2] = await Promise.all([
      api(`/purchases/${purchaseId}/payments`, owner.cookie, {
        method: "POST",
        body: JSON.stringify({ amount: remaining, paymentDate: today, notes: "conc-a" }),
      }),
      api(`/purchases/${purchaseId}/payments`, owner.cookie, {
        method: "POST",
        body: JSON.stringify({ amount: remaining, paymentDate: today, notes: "conc-b" }),
      }),
    ]);
    const purchaseAfter = await api(`/purchases/${purchaseId}`, owner.cookie);
    const payList = await api(`/purchases/${purchaseId}/payments`, owner.cookie);
    const purchaseOneOk =
      (pPay1.status === 201 && pPay2.status === 400) ||
      (pPay2.status === 201 && pPay1.status === 400);
    expect(
      "concurrent_purchase_payments",
      purchaseOneOk &&
        round(parseFloat(purchaseAfter.body?.amount_paid ?? purchaseAfter.body?.amountPaid)) === remaining &&
        (payList.body?.length ?? 0) === 1,
      `p1=${pPay1.status} p2=${pPay2.status} paid=${purchaseAfter.body?.amountPaid} count=${payList.body?.length}`,
    );

    const overPay = await api(`/purchases/${purchaseId}/payments`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ amount: 1, paymentDate: today }),
    });
    expect("purchase_overpayment_rejected", overPay.status === 400);

    const product = await createProductWithStock(owner.cookie, {
        name: e2eName("Pay Safety Product"),
        category: "rings",
        weight: "0.12",
        purity: "22K",
        quantity: 2,
        barcode: e2eBarcode("PAY"),
        metal_type: "gold",
      });
    track(tracker, "products", product.body?.id);
    const cust = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Pay Safety Customer"), mobile: e2eMobile("2") }),
    });
    track(tracker, "customers", cust.body?.id);

    const item = buildSaleItem(product.body.id);
    const sale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: cust.body.id,
        saleDate: today,
        totalAmount: item.lineTotal,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: item.gstAmount,
        items: [item],
      }),
    });
    track(tracker, "sales", sale.body?.id);
    const saleRemaining = item.lineTotal;
    const [sPay1, sPay2] = await Promise.all([
      api(`/sales/${sale.body.id}/payments`, owner.cookie, {
        method: "POST",
        body: JSON.stringify({ amount: saleRemaining, paymentDate: today, notes: "s1", paymentMethod: "cash" }),
      }),
      api(`/sales/${sale.body.id}/payments`, owner.cookie, {
        method: "POST",
        body: JSON.stringify({ amount: saleRemaining, paymentDate: today, notes: "s2", paymentMethod: "upi" }),
      }),
    ]);
    const saleAfter = await api(`/sales/${sale.body.id}`, owner.cookie);
    const salePayList = await api(`/sales/${sale.body.id}/payments`, owner.cookie);
    const saleOneOk =
      (sPay1.status === 201 && sPay2.status === 400) ||
      (sPay2.status === 201 && sPay1.status === 400);
    expect(
      "concurrent_sale_payments",
      saleOneOk &&
        round(parseFloat(saleAfter.body?.advancePaid)) === saleRemaining &&
        (salePayList.body?.length ?? 0) === 1,
    );

    const void1 = await api(`/sales/${sale.body.id}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "Pay safety void test" }),
    });
    expect("void_first_ok", void1.status === 200);
    const void2 = await api(`/sales/${sale.body.id}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "Duplicate void" }),
    });
    expect("duplicate_void_rejected", void2.status === 409 || void2.status === 400);

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\nSUMMARY: ${failed === 0 ? "ALL PASS" : `${failed} FAILED`} (${checks.length} checks)`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await cleanupTracked(tracker, owner.cookie);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
