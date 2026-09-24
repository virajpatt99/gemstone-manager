/**
 * E2E: Task 6A purchase financial integrity.
 * Run: node scripts/e2e-purchase-financial-integrity.mjs
 */
import {
  E2E_PREFIX,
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

const round = (v) => Math.round(v * 100) / 100;
const today = new Date().toISOString().split("T")[0];

function computePurchaseLine({
  intakeType = "material",
  net = 0.12,
  pcs = 1,
  rate = 65000,
  makingChargeType = "fixed",
  makingChargeValue = 0,
  gstPercent = 0,
}) {
  const p = Math.max(1, pcs);
  const metalValueRaw = rate * net * p;
  const isMaterialLike = intakeType === "material" || intakeType === "melt";
  const adjVal = Math.max(0, makingChargeValue);
  const makingRaw = isMaterialLike
    ? adjVal
    : makingChargeType === "fixed"
      ? adjVal * p
      : (metalValueRaw * adjVal) / 100;
  const taxableRaw = metalValueRaw + makingRaw;
  const gstRate =
    intakeType === "material" || intakeType === "melt"
      ? 0
      : Math.max(0, gstPercent) / 100;
  const gstRaw = taxableRaw * gstRate;
  const lineTotal = round(taxableRaw + gstRaw);
  return {
    metalValue: round(metalValueRaw),
    makingChargeAmount: round(makingRaw),
    taxableValue: round(taxableRaw),
    gstAmount: round(gstRaw),
    lineTotal,
  };
}

function buildLine(intakeType, overrides = {}) {
  const net = overrides.net ?? 0.12;
  const pcs = overrides.pcs ?? 1;
  const rate = overrides.rate ?? 65000;
  const calc = computePurchaseLine({
    intakeType,
    net,
    pcs,
    rate,
    makingChargeType: overrides.makingChargeType ?? "fixed",
    makingChargeValue: overrides.makingChargeValue ?? 0,
    gstPercent: overrides.gstPercent ?? 0,
  });
  return {
    intakeType,
    metalType: overrides.metal ?? "gold",
    purity: overrides.purity ?? "22K",
    pcs,
    netWeight: String(net),
    grossWeight: String(net + 0.01),
    metalRate: String(rate),
    makingChargeType: overrides.makingChargeType ?? "fixed",
    makingChargeValue: String(overrides.makingChargeValue ?? 0),
    gstPercent: String(overrides.gstPercent ?? 0),
    description: overrides.description ?? e2eName(`${intakeType} line`),
    item_type_key: overrides.itemTypeKey ?? "jhumka",
    productId: overrides.productId,
    newProduct: overrides.newProduct,
    ...calc,
    ...overrides.extra,
  };
}

async function countE2ePurchases(cookie) {
  const res = await api(`/purchases?q=${encodeURIComponent(E2E_PREFIX)}`, cookie);
  return Array.isArray(res.body) ? res.body.length : 0;
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  try {
    const baseProduct = await createProductWithStock(owner.cookie, {
      name: e2eName("Fin Integrity Base"),
      category: "rings",
      weight: 0.1,
      purity: "22K",
      quantity: 4,
      metal_type: "gold",
      barcode: e2eBarcode("FI-BASE"),
    });
    track(tracker, "products", baseProduct.body?.id);

    // A — valid material purchase
    const matLine = buildLine("material", {
      net: 2.5,
      rate: 62000,
      makingChargeValue: 150,
      description: e2eName("Material Integrity"),
    });
    const matPurchase = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Material Supplier"),
        totalAmount: matLine.lineTotal,
        gstAmount: matLine.gstAmount,
        amountPaid: 0,
        items: [matLine],
      }),
    });
    track(tracker, "purchases", matPurchase.body?.id);
    expect(
      "A_valid_material_purchase",
      matPurchase.status === 201 &&
        round(parseFloat(matPurchase.body?.total_amount ?? matPurchase.body?.totalAmount)) ===
          matLine.lineTotal &&
        !!matPurchase.body?.items?.[0]?.material_lot_id,
      `status=${matPurchase.status} total=${matPurchase.body?.totalAmount}`,
    );

    // B — valid finished + restock with GST and percentage adjustment
    const finLine = buildLine("finished", {
      net: 0.155,
      rate: 72500,
      makingChargeType: "percentage",
      makingChargeValue: 8,
      gstPercent: 3,
      itemTypeKey: "jhumka",
      newProduct: {
        name: e2eName("Finished Integrity"),
        item_type_key: "jhumka",
        category: "earrings",
        purity: "22K",
        weight: 0.155,
        gross_weight: 0.165,
        metal_type: "gold",
      },
    });
    const restockLine = buildLine("restock", {
      productId: baseProduct.body.id,
      net: 0.1,
      pcs: 2,
      rate: 68000,
      makingChargeType: "fixed",
      makingChargeValue: 250,
      gstPercent: 3,
    });
    const comboTotal = round(finLine.lineTotal + restockLine.lineTotal);
    const comboGst = round(finLine.gstAmount + restockLine.gstAmount);
    const finRestock = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Finished Restock Supplier"),
        totalAmount: comboTotal,
        gstAmount: comboGst,
        amountPaid: round(comboTotal * 0.4),
        items: [finLine, restockLine],
      }),
    });
    track(tracker, "purchases", finRestock.body?.id);
    for (const item of finRestock.body?.items ?? []) {
      track(tracker, "products", item.product_id ?? item.productId);
    }
    const restockItem = finRestock.body?.items?.find(
      (it) => (it.intake_type ?? it.intakeType) === "restock",
    );
    expect(
      "B_valid_finished_restock",
      finRestock.status === 201 &&
        round(parseFloat(finRestock.body?.total_amount ?? finRestock.body?.totalAmount)) ===
          comboTotal &&
        finRestock.body?.status === "partial" &&
        !!restockItem?.product_id,
      `status=${finRestock.status} total=${finRestock.body?.totalAmount}`,
    );

    // C — tampered purchase total rejected
    const tamperTotalLine = buildLine("material", { net: 0.08 });
    const tamperTotal = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Tamper Total"),
        totalAmount: tamperTotalLine.lineTotal + 500,
        gstAmount: tamperTotalLine.gstAmount,
        amountPaid: 0,
        items: [tamperTotalLine],
      }),
    });
    expect(
      "C_tampered_total_rejected",
      tamperTotal.status === 400 &&
        String(tamperTotal.body?.error ?? "").includes("totalAmount"),
      `status=${tamperTotal.status} err=${tamperTotal.body?.error}`,
    );

    // D — tampered line total rejected
    const tamperLine = buildLine("material", { net: 0.09 });
    tamperLine.lineTotal = round(tamperLine.lineTotal + 100);
    const tamperLineRes = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Tamper Line"),
        totalAmount: tamperLine.lineTotal,
        gstAmount: tamperLine.gstAmount,
        amountPaid: 0,
        items: [tamperLine],
      }),
    });
    expect(
      "D_tampered_line_rejected",
      tamperLineRes.status === 400 &&
        String(tamperLineRes.body?.error ?? "").includes("lineTotal"),
      `status=${tamperLineRes.status} err=${tamperLineRes.body?.error}`,
    );

    // E/F/G — initial payment amounts
    const payLine = buildLine("material", { net: 0.11, rate: 64000 });
    const payUnder = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Pay Under"),
        totalAmount: payLine.lineTotal,
        gstAmount: payLine.gstAmount,
        amountPaid: round(payLine.lineTotal * 0.5),
        items: [payLine],
      }),
    });
    track(tracker, "purchases", payUnder.body?.id);
    expect(
      "E_amount_paid_under_total",
      payUnder.status === 201 && payUnder.body?.status === "partial",
      `status=${payUnder.status} purchaseStatus=${payUnder.body?.status}`,
    );

    const payExactLine = buildLine("material", { net: 0.07, rate: 63000 });
    const payExact = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Pay Exact"),
        totalAmount: payExactLine.lineTotal,
        gstAmount: payExactLine.gstAmount,
        amountPaid: payExactLine.lineTotal,
        items: [payExactLine],
      }),
    });
    track(tracker, "purchases", payExact.body?.id);
    expect(
      "F_amount_paid_equals_total",
      payExact.status === 201 &&
        payExact.body?.status === "completed" &&
        round(parseFloat(payExact.body?.remaining_amount ?? payExact.body?.remainingAmount)) === 0,
      `status=${payExact.status} remaining=${payExact.body?.remainingAmount}`,
    );

    const payOverLine = buildLine("material", { net: 0.06, rate: 63500 });
    const payOver = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Pay Over"),
        totalAmount: payOverLine.lineTotal,
        gstAmount: payOverLine.gstAmount,
        amountPaid: round(payOverLine.lineTotal + 1),
        items: [payOverLine],
      }),
    });
    expect(
      "G_amount_paid_over_total_rejected",
      payOver.status === 400 &&
        String(payOver.body?.error ?? "").toLowerCase().includes("exceed"),
      `status=${payOver.status} err=${payOver.body?.error}`,
    );

    // H — server-calculated remaining
    expect(
      "H_remaining_amount_correct",
      payUnder.status === 201 &&
        round(parseFloat(payUnder.body?.remaining_amount ?? payUnder.body?.remainingAmount)) ===
          round(payLine.lineTotal - payLine.lineTotal * 0.5),
      `remaining=${payUnder.body?.remainingAmount}`,
    );

    // I — failed financial validation creates no partial purchase
    const countBefore = await countE2ePurchases(owner.cookie);
    const rollbackLine = buildLine("material", { net: 0.05 });
    rollbackLine.lineTotal = round(rollbackLine.lineTotal + 50);
    const rollbackRes = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Rollback Test"),
        totalAmount: rollbackLine.lineTotal,
        gstAmount: rollbackLine.gstAmount,
        amountPaid: 0,
        items: [rollbackLine],
      }),
    });
    const countAfter = await countE2ePurchases(owner.cookie);
    expect(
      "I_no_partial_purchase_on_fail",
      rollbackRes.status === 400 && countAfter === countBefore,
      `before=${countBefore} after=${countAfter}`,
    );

    // J — existing purchase payment overpayment protection
    const partialPurchase = payUnder.body;
    const partialId = partialPurchase?.id;
    const partialRemaining = round(
      parseFloat(partialPurchase?.remaining_amount ?? partialPurchase?.remainingAmount),
    );
    const overPay = await api(`/purchases/${partialId}/payments`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        amount: partialRemaining + 100,
        paymentDate: today,
        notes: "overpay probe",
      }),
    });
    expect(
      "J_payment_endpoint_overpayment",
      overPay.status === 400,
      `status=${overPay.status} err=${overPay.body?.error}`,
    );

    // K — inventory/material behavior unchanged after valid purchase
    const matLotId = matPurchase.body?.items?.[0]?.material_lot_id;
    const matLot = matLotId
      ? await api(`/material-stock/${matLotId}`, owner.cookie)
      : { status: 0, body: null };
    const baseAfter = await api(`/products/${baseProduct.body.id}`, owner.cookie);
    expect(
      "K_material_lot_created",
      matLot.status === 200 &&
        parseFloat(matLot.body?.remaining_net_weight ?? matLot.body?.remainingNetWeight ?? 0) > 0,
      `lotStatus=${matLot.status}`,
    );
    expect(
      "K_restock_qty_increased",
      baseAfter.status === 200 && baseAfter.body?.quantity === 6,
      `qty=${baseAfter.body?.quantity}`,
    );

    // Decimal rounding — same 2-decimal precision as sales
    const roundLine = computePurchaseLine({
      intakeType: "finished",
      net: 0.127,
      rate: 72333.33,
      makingChargeType: "percentage",
      makingChargeValue: 7.5,
      gstPercent: 3,
    });
    const roundItem = buildLine("finished", {
      net: 0.127,
      rate: 72333.33,
      makingChargeType: "percentage",
      makingChargeValue: 7.5,
      gstPercent: 3,
      itemTypeKey: "vinti",
      newProduct: {
        name: e2eName("Rounding Ring"),
        item_type_key: "vinti",
        category: "rings",
        purity: "22K",
        weight: 0.127,
        metal_type: "gold",
      },
    });
    const roundPurchase = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Rounding Supplier"),
        totalAmount: roundLine.lineTotal,
        gstAmount: roundLine.gstAmount,
        amountPaid: 0,
        items: [roundItem],
      }),
    });
    track(tracker, "purchases", roundPurchase.body?.id);
    track(tracker, "products", roundPurchase.body?.items?.[0]?.product_id);
    expect(
      "rounding_two_decimal_precision",
      roundPurchase.status === 201 &&
        round(parseFloat(roundPurchase.body?.total_amount ?? roundPurchase.body?.totalAmount)) ===
          roundLine.lineTotal,
      `status=${roundPurchase.status} total=${roundPurchase.body?.totalAmount} expected=${roundLine.lineTotal}`,
    );

    const failed = checks.filter((c) => !c.ok);
    console.log(`\nE2E_PURCHASE_FINANCIAL_INTEGRITY: ${failed.length === 0 ? "PASS" : "FAIL"} (${checks.length - failed.length}/${checks.length})`);
    if (failed.length) {
      for (const f of failed) console.log(`  FAIL: ${f.name} — ${f.detail}`);
      process.exitCode = 1;
    }
  } catch (err) {
    console.error("E2E_PURCHASE_FINANCIAL_INTEGRITY_ERROR:", err.message);
    process.exitCode = 1;
  } finally {
    try {
      const owner = await loginOwner();
      await cleanupTracked(tracker, owner.cookie);
    } catch (cleanupErr) {
      console.error("E2E_CLEANUP_FAILED:", cleanupErr.message);
      process.exitCode = 1;
    }
  }
}

main();
