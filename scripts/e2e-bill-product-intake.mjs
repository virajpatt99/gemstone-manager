/**
 * E2E: bill product intake + stock gates (disposable E2E records, cleaned up).
 * Run: node scripts/e2e-bill-product-intake.mjs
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
import { BILLING_STOCK_REASON, computeAdjustmentPhysicalCount } from "../artifacts/jewelry-shop/src/lib/saleStockIntake.ts";

function computeLine(rate, netWeight, pcs, mcType, mcVal) {
  const net = parseFloat(netWeight);
  const p = Math.max(1, pcs);
  const metalValue = rate * net * p;
  const making = mcType === "fixed" ? mcVal * p : (metalValue * mcVal) / 100;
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

function buildItem(productId, rate, netWeight, pcs = 1) {
  const c = computeLine(rate, netWeight, pcs, "fixed", 0);
  return {
    productId,
    pcs,
    netWeight,
    grossWeight: netWeight,
    purity: "22K",
    metalType: "gold",
    makingChargeType: "fixed",
    makingChargeValue: "0",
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
    const pRes = await createProductWithStock(owner.cookie, {
      name: e2eName("bill ring"),
      category: "rings",
      weight: "9.5",
      purity: "22K",
      quantity: 2,
      metal_type: "gold",
    });
    expect("A_create_with_opening", pRes.status === 201 && pRes.body?.quantity === 2, `status=${pRes.status}`);
    const productId = pRes.body?.id;
    track(tracker, "products", productId);

    const customer = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("bill cust"), mobile: e2eMobile("7") }),
    });
    track(tracker, "customers", customer.body?.id);

    const item = buildItem(productId, rate, "9.5", 2);
    const sale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: customer.body.id,
        saleDate: today,
        totalAmount: item.lineTotal,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: item.gstAmount,
        items: [item],
      }),
    });
    expect("B_sale_two_pcs", sale.status === 201, `status=${sale.status} err=${sale.body?.error}`);
    track(tracker, "sales", sale.body?.id);

    const overItem = buildItem(productId, rate, "9.5", 1);
    const over = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: customer.body.id,
        saleDate: today,
        totalAmount: overItem.lineTotal,
        advancePaid: 0,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: overItem.gstAmount,
        items: [overItem],
      }),
    });
    expect(
      "C_over_stock_blocked",
      over.status === 400 && String(over.body?.error ?? "").includes("Insufficient"),
      `status=${over.status}`,
    );

    const physical = computeAdjustmentPhysicalCount(0, 1);
    expect("D_adjust_count", physical === 1);

    const adjust = await api("/stock-adjustments", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        productId,
        physicalCount: physical,
        reason: BILLING_STOCK_REASON,
        expectedQuantity: 0,
      }),
    });
    expect("E_restock_adjustment", adjust.status === 201, `status=${adjust.status}`);

    const dupOpen = await api("/opening-stock", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        productId,
        quantity: 1,
        reason: BILLING_STOCK_REASON,
        expectedQuantity: 1,
      }),
    });
    expect(
      "F_opening_blocked_after_movements",
      dupOpen.status === 400 && String(dupOpen.body?.error ?? "").includes("movement"),
      `status=${dupOpen.status}`,
    );

    console.log(`\nSUMMARY: ${checks.every((c) => c.ok) ? "ALL PASS" : "FAILURES"}`);
    if (!checks.every((c) => c.ok)) process.exitCode = 1;
  } finally {
    const cleanup = await cleanupTracked(tracker, owner.cookie);
    if (cleanup.warnings?.length) console.warn("cleanup warnings:", cleanup.warnings);
    console.log("cleanup:", cleanup);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
