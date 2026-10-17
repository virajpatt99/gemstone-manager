/**
 * E2E: B1+B2+B3 sales billing integrity (disposable records only).
 * Run: node scripts/e2e-sales-billing-integrity.mjs
 */
import {
  api,
  cleanupTracked,
  createProductWithStock,
  createTracker,
  e2eBarcode,
  e2eMobile,
  e2eName,
  loginOwner,
  makeExpect,
  track,
} from "./e2e-helpers.mjs";

function computeLine(rate, netWeight, pcs, mcType, mcVal) {
  const net = parseFloat(netWeight);
  const p = Math.max(1, pcs);
  const metalValue = rate * net * p;
  const making =
    mcType === "fixed" ? mcVal * p : (metalValue * mcVal) / 100;
  const taxable = metalValue + making;
  const gst = taxable * 0.03;
  const lineTotal = taxable + gst;
  const round = (v) => Math.round(v * 100) / 100;
  return {
    metalValue: round(metalValue),
    makingChargeAmount: round(making),
    taxableValue: round(taxable),
    gstAmount: round(gst),
    lineTotal: round(lineTotal),
  };
}

function buildItem(productId, name, rate, netWeight, mcType, mcVal, pcs = 1) {
  const c = computeLine(rate, netWeight, pcs, mcType, mcVal);
  return {
    productId,
    pcs,
    netWeight,
    grossWeight: netWeight,
    purity: "22K",
    metalType: "gold",
    makingChargeType: mcType,
    makingChargeValue: String(mcVal),
    description: name,
    ...c,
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
        name: e2eName("billing customer"),
        mobile: e2eMobile("8"),
      }),
    });
    track(tracker, "customers", customer.body?.id);
    const customerId = customer.body?.id;

    const mkProduct = async (suffix, qty = 1) => {
      const p = await createProductWithStock(owner.cookie, {
        name: e2eName(`ring ${suffix}`),
        category: "rings",
        metalType: "gold",
        purity: "22K",
        weight: "0.15",
        grossWeight: "0.16",
        quantity: qty,
        barcode: e2eBarcode(suffix),
      });
      track(tracker, "products", p.body?.id);
      return p.body;
    };

    const p1 = await mkProduct("b1-a", 3);
    const p2 = await mkProduct("b1-b", 2);

    const item1 = buildItem(p1.id, p1.name, rate, "0.15", "percentage", 20);
    const item2 = buildItem(p2.id, p2.name, rate, "0.2", "percentage", 15);
    const multiTotal = item1.lineTotal + item2.lineTotal;
    const multiGst = item1.gstAmount + item2.gstAmount;

    // A — valid single-item sale
    const saleA = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: item1.lineTotal,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: item1.gstAmount,
        items: [item1],
      }),
    });
    track(tracker, "sales", saleA.body?.id);
    expect(
      "A_single_item_sale",
      saleA.status === 201 &&
        parseFloat(saleA.body?.totalAmount) === item1.lineTotal &&
        saleA.body?.status === "pending",
      `status=${saleA.status} total=${saleA.body?.totalAmount}`,
    );

    // B — valid multi-item sale
    const saleB = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: multiTotal,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: multiGst,
        items: [item1, item2],
      }),
    });
    track(tracker, "sales", saleB.body?.id);
    expect(
      "B_multi_item_sale",
      saleB.status === 201 &&
        parseFloat(saleB.body?.totalAmount) === multiTotal &&
        (saleB.body?.items?.length ?? 0) === 2,
      `status=${saleB.status} total=${saleB.body?.totalAmount}`,
    );

    // C — tampered totalAmount
    const tamperedTotal = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: item1.lineTotal * 2,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: item1.gstAmount,
        items: [item1],
      }),
    });
    expect(
      "C_tampered_total",
      tamperedTotal.status === 400,
      tamperedTotal.body?.error ?? `HTTP ${tamperedTotal.status}`,
    );

    // D — tampered lineTotal
    const tamperedLine = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: item1.lineTotal,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: item1.gstAmount,
        items: [{ ...item1, lineTotal: item1.lineTotal + 1000 }],
      }),
    });
    expect(
      "D_tampered_line",
      tamperedLine.status === 400,
      tamperedLine.body?.error ?? `HTTP ${tamperedLine.status}`,
    );

    // E — full payment at sale creation
    const pFull = await mkProduct("full-pay", 1);
    const itemFull = buildItem(pFull.id, pFull.name, rate, "0.15", "fixed", 500);
    const saleE = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: itemFull.lineTotal,
        advancePaid: itemFull.lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: itemFull.gstAmount,
        items: [itemFull],
      }),
    });
    track(tracker, "sales", saleE.body?.id);
    const payE = await api(`/sales/${saleE.body?.id}/payments`, owner.cookie);
    expect(
      "E_full_payment_at_create",
      saleE.status === 201 &&
        saleE.body?.status === "completed" &&
        parseFloat(saleE.body?.remainingAmount) === 0 &&
        (payE.body?.length ?? 0) === 1,
      `sale=${saleE.status} payments=${payE.body?.length}`,
    );

    // F — partial payment after creation
    const pPartial = await mkProduct("partial-pay", 1);
    const itemPartial = buildItem(pPartial.id, pPartial.name, rate, "0.15", "percentage", 10);
    const saleF = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: itemPartial.lineTotal,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: itemPartial.gstAmount,
        items: [itemPartial],
      }),
    });
    track(tracker, "sales", saleF.body?.id);
    const partialAmt = Math.round(itemPartial.lineTotal * 0.4 * 100) / 100;
    const payF = await api(`/sales/${saleF.body?.id}/payments`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ amount: partialAmt, paymentDate: today, notes: "partial", paymentMethod: "cash" }),
    });
    const saleFAfter = await api(`/sales/${saleF.body?.id}`, owner.cookie);
    const payFList = await api(`/sales/${saleF.body?.id}/payments`, owner.cookie);
    expect(
      "F_partial_payment",
      payF.status === 201 &&
        saleFAfter.body?.status === "partial" &&
        parseFloat(saleFAfter.body?.advancePaid) === partialAmt &&
        (payFList.body?.length ?? 0) === 1,
      `pay=${payF.status} advance=${saleFAfter.body?.advancePaid}`,
    );

    // G — over-payment
    const pOver = await mkProduct("over-pay", 1);
    const itemOver = buildItem(pOver.id, pOver.name, rate, "0.15", "percentage", 10);
    const saleG = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: itemOver.lineTotal,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: itemOver.gstAmount,
        items: [itemOver],
      }),
    });
    track(tracker, "sales", saleG.body?.id);
    const beforeG = await api(`/sales/${saleG.body?.id}`, owner.cookie);
    const overPay = await api(`/sales/${saleG.body?.id}/payments`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        amount: itemOver.lineTotal + 100,
        paymentDate: today,
        paymentMethod: "cash",
      }),
    });
    const afterG = await api(`/sales/${saleG.body?.id}`, owner.cookie);
    const payGList = await api(`/sales/${saleG.body?.id}/payments`, owner.cookie);
    expect(
      "G_over_payment",
      overPay.status === 400 &&
        parseFloat(afterG.body?.advancePaid) === parseFloat(beforeG.body?.advancePaid) &&
        (payGList.body?.length ?? 0) === 0,
      overPay.body?.error ?? `HTTP ${overPay.status}`,
    );

    // H — negative payment
    const negPay = await api(`/sales/${saleG.body?.id}/payments`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ amount: -50, paymentDate: today, paymentMethod: "cash" }),
    });
    expect(
      "H_negative_payment",
      negPay.status === 400,
      negPay.body?.error ?? `HTTP ${negPay.status}`,
    );

    // I — concurrent payment attempts (one should fail)
    const pConc = await mkProduct("conc-pay", 1);
    const itemConc = buildItem(pConc.id, pConc.name, rate, "0.15", "percentage", 10);
    const saleI = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        totalAmount: itemConc.lineTotal,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: itemConc.gstAmount,
        items: [itemConc],
      }),
    });
    track(tracker, "sales", saleI.body?.id);
    const remainingI = itemConc.lineTotal;
    const [conc1, conc2] = await Promise.all([
      api(`/sales/${saleI.body?.id}/payments`, owner.cookie, {
        method: "POST",
        body: JSON.stringify({ amount: remainingI, paymentDate: today, notes: "c1", paymentMethod: "cash" }),
      }),
      api(`/sales/${saleI.body?.id}/payments`, owner.cookie, {
        method: "POST",
        body: JSON.stringify({ amount: remainingI, paymentDate: today, notes: "c2", paymentMethod: "upi" }),
      }),
    ]);
    const saleIAfter = await api(`/sales/${saleI.body?.id}`, owner.cookie);
    const payIList = await api(`/sales/${saleI.body?.id}/payments`, owner.cookie);
    const oneOkOneFail =
      (conc1.status === 201 && conc2.status === 400) ||
      (conc2.status === 201 && conc1.status === 400);
    expect(
      "I_concurrent_payments",
      oneOkOneFail &&
        parseFloat(saleIAfter.body?.advancePaid) === remainingI &&
        (payIList.body?.length ?? 0) === 1,
      `c1=${conc1.status} c2=${conc2.status} payments=${payIList.body?.length}`,
    );

    // J — PATCH financial fields rejected; notes still works
    const patchAdvance = await api(`/sales/${saleA.body?.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ advancePaid: 99999 }),
    });
    const patchRemaining = await api(`/sales/${saleA.body?.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ remainingAmount: 0 }),
    });
    const patchStatus = await api(`/sales/${saleA.body?.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "completed" }),
    });
    const patchNotes = await api(`/sales/${saleA.body?.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ notes: e2eName("notes ok") }),
    });
    expect(
      "J_patch_financial_rejected",
      patchAdvance.status === 400 &&
        patchRemaining.status === 400 &&
        patchStatus.status === 400 &&
        patchNotes.status === 200,
      `adv=${patchAdvance.status} rem=${patchRemaining.status} st=${patchStatus.status} notes=${patchNotes.status}`,
    );

    // K — rollback on invalid payment (sale unchanged)
    const beforeK = await api(`/sales/${saleF.body?.id}`, owner.cookie);
    const failK = await api(`/sales/${saleF.body?.id}/payments`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        amount: parseFloat(beforeK.body?.remainingAmount) + 500,
        paymentDate: today,
        paymentMethod: "cash",
      }),
    });
    const afterK = await api(`/sales/${saleF.body?.id}`, owner.cookie);
    expect(
      "K_rollback_on_fail",
      failK.status === 400 &&
        parseFloat(afterK.body?.advancePaid) === parseFloat(beforeK.body?.advancePaid) &&
        afterK.body?.status === beforeK.body?.status,
      failK.body?.error ?? `HTTP ${failK.status}`,
    );

    const failed = checks.filter((c) => !c.ok);
    console.log("\nSUMMARY:", failed.length === 0 ? "ALL PASS" : `${failed.length} FAIL`);
    if (failed.length) {
      for (const f of failed) console.log(" FAIL:", f.name, f.detail);
      process.exitCode = 1;
    }
  } finally {
    const warnings = await cleanupTracked(tracker, owner.cookie);
    if (warnings.length) console.log("CLEANUP_WARNINGS:", warnings.join("; "));
  }
}

void main();
