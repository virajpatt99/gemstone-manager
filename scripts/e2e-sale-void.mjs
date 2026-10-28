/**
 * E2E: Sale void + stock restoration (I2).
 * Run: node scripts/e2e-sale-void.mjs
 */
import { api, cleanupTracked, createTracker, e2eBarcode, e2eMobile, e2eName, login, loginOwner, makeExpect, track, createProductWithStock } from "./e2e-helpers.mjs";

const rate = 125000;
const today = new Date().toISOString().split("T")[0];
const round = (v) => Math.round(v * 100) / 100;

function computeLine(netWeight, pcs = 1, mcPct = 20) {
  const net = parseFloat(netWeight);
  const p = Math.max(1, pcs);
  const metalValue = rate * net * p;
  const making = (metalValue * mcPct) / 100;
  const taxable = metalValue + making;
  const gst = taxable * 0.03;
  const lineTotal = taxable + gst;
  return {
    metalValue: round(metalValue),
    makingChargeAmount: round(making),
    taxableValue: round(taxable),
    gstAmount: round(gst),
    lineTotal: round(lineTotal),
  };
}

function buildItem(productId, name, netWeight, pcs = 1) {
  const c = computeLine(netWeight, pcs);
  return {
    productId,
    pcs,
    netWeight,
    grossWeight: netWeight,
    purity: "22K",
    metalType: "gold",
    makingChargeType: "percentage",
    makingChargeValue: "20",
    description: name,
    ...c,
  };
}

async function createSale(owner, customerId, items, opts = {}) {
  const lineItems = Array.isArray(items) ? items : [items];
  const total = round(lineItems.reduce((a, it) => a + it.lineTotal, 0));
  const gst = round(lineItems.reduce((a, it) => a + it.gstAmount, 0));
  const advance = opts.advancePaid ?? total;
  const sale = await api("/sales", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      customerId,
      saleDate: opts.saleDate ?? today,
      totalAmount: total,
      advancePaid: advance,
      paymentMethod: "cash",
      metalRate: rate,
      gstAmount: gst,
      items: lineItems,
    }),
  });
  return { sale, total, gst };
}

async function voidSale(cookie, saleId, reason = "E2E billing mistake") {
  return api(`/sales/${saleId}/void`, cookie, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  const mgrMobile = e2eMobile("9");
  const wrkMobile = e2eMobile("8");
  const custMobile = e2eMobile("7");

  const mgrUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Void Manager"), mobile: mgrMobile, pin: "1234", role: "manager" }),
  });
  track(tracker, "users", mgrUser.body?.id);
  const mgr = await login(mgrMobile, "1234");

  const wrkUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Void Worker"), mobile: wrkMobile, pin: "1234", role: "worker" }),
  });
  track(tracker, "users", wrkUser.body?.id);
  const worker = await login(wrkMobile, "1234");

  const customerRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Void Customer"), mobile: custMobile }),
  });
  track(tracker, "customers", customerRec.body?.id);
  const custUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Void Customer User"),
      mobile: custMobile,
      pin: "1234",
      role: "customer",
      customerId: customerRec.body?.id,
    }),
  });
  track(tracker, "users", custUser.body?.id);
  const customer = await login(custMobile, "1234");

  try {
    const mkProduct = async (suffix, qty = 5) => {
      const p = await createProductWithStock(owner.cookie, {
          name: e2eName(`Void ${suffix}`),
          category: "rings",
          metalType: "gold",
          purity: "22K",
          weight: "0.15",
          grossWeight: "0.16",
          quantity: qty,
          barcode: e2eBarcode(`void-${suffix}`),
      });
      track(tracker, "products", p.body?.id);
      return p.body;
    };

    // --- Single-item void (owner) ---
    const p1 = await mkProduct("single", 5);
    const item1 = buildItem(p1.id, p1.name, "0.15", 2);
    const { sale: sale1 } = await createSale(owner, customerRec.body.id, item1);
    track(tracker, "sales", sale1.body?.id);
    const sale1Id = sale1.body.id;
    const beforeQty = (await api(`/products/${p1.id}`, owner.cookie)).body?.quantity;

    const voidOwner = await voidSale(owner.cookie, sale1Id);
    expect("owner_can_void", voidOwner.status === 200 && voidOwner.body?.status === "voided");
    const afterQty = (await api(`/products/${p1.id}`, owner.cookie)).body?.quantity;
    expect("single_item_restores_qty", afterQty === beforeQty + 2, `before=${beforeQty} after=${afterQty}`);
    expect("product_status_in_stock", (await api(`/products/${p1.id}`, owner.cookie)).body?.status === "in_stock");

    // --- Manager can void ---
    const p2 = await mkProduct("mgr", 3);
    const item2 = buildItem(p2.id, p2.name, "0.15", 1);
    const { sale: sale2 } = await createSale(owner, customerRec.body.id, item2);
    track(tracker, "sales", sale2.body?.id);
    const voidMgr = await voidSale(mgr.cookie, sale2.body.id);
    expect("manager_can_void", voidMgr.status === 200 && voidMgr.body?.status === "voided");

    // --- Worker cannot void ---
    const p3 = await mkProduct("wrk-block", 3);
    const item3 = buildItem(p3.id, p3.name, "0.15", 1);
    const { sale: sale3 } = await createSale(owner, customerRec.body.id, item3);
    track(tracker, "sales", sale3.body?.id);
    const voidWrk = await voidSale(worker.cookie, sale3.body.id);
    expect("worker_cannot_void", voidWrk.status === 403);

    // --- Customer cannot void ---
    const voidCust = await voidSale(customer.cookie, sale3.body.id);
    expect("customer_cannot_void", voidCust.status === 403);

    // --- Multi-item void ---
    const pA = await mkProduct("multi-a", 4);
    const pB = await mkProduct("multi-b", 4);
    const multiItems = [
      buildItem(pA.id, pA.name, "0.15", 2),
      buildItem(pB.id, pB.name, "0.12", 1),
    ];
    const qtyA0 = (await api(`/products/${pA.id}`, owner.cookie)).body?.quantity;
    const qtyB0 = (await api(`/products/${pB.id}`, owner.cookie)).body?.quantity;
    const { sale: saleMulti } = await createSale(owner, customerRec.body.id, multiItems);
    track(tracker, "sales", saleMulti.body?.id);
    await voidSale(owner.cookie, saleMulti.body.id);
    const qtyA1 = (await api(`/products/${pA.id}`, owner.cookie)).body?.quantity;
    const qtyB1 = (await api(`/products/${pB.id}`, owner.cookie)).body?.quantity;
    expect("multi_item_restores_all", qtyA1 === qtyA0 && qtyB1 === qtyB0, `A ${qtyA0}->${qtyA1} B ${qtyB0}->${qtyB1}`);

    // --- Already voided ---
    const dupVoid = await voidSale(owner.cookie, sale1Id);
    expect("already_voided_rejected", dupVoid.status === 409);

    // --- Missing reason ---
    const p4 = await mkProduct("no-reason", 2);
    const item4 = buildItem(p4.id, p4.name, "0.15", 1);
    const { sale: sale4 } = await createSale(owner, customerRec.body.id, item4);
    track(tracker, "sales", sale4.body?.id);
    const noReason = await api(`/sales/${sale4.body.id}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "  " }),
    });
    expect("missing_reason_rejected", noReason.status === 400);

    // --- Partial payment preserved ---
    const p5 = await mkProduct("partial", 3);
    const item5 = buildItem(p5.id, p5.name, "0.15", 1);
    const { sale: sale5, total: total5 } = await createSale(owner, customerRec.body.id, item5, {
      advancePaid: round(item5.lineTotal / 2),
    });
    track(tracker, "sales", sale5.body?.id);
    const paymentsBefore = await api(`/sales/${sale5.body.id}/payments`, owner.cookie);
    const finBefore = await api(`/sales/${sale5.body.id}`, owner.cookie);
    await voidSale(owner.cookie, sale5.body.id, "Partial payment void test");
    const paymentsAfter = await api(`/sales/${sale5.body.id}/payments`, owner.cookie);
    const finAfter = await api(`/sales/${sale5.body.id}`, owner.cookie);
    expect(
      "partial_payment_history_preserved",
      (paymentsAfter.body?.length ?? 0) === (paymentsBefore.body?.length ?? 0) &&
        parseFloat(finAfter.body?.advancePaid) === parseFloat(finBefore.body?.advancePaid) &&
        parseFloat(finAfter.body?.totalAmount) === parseFloat(finBefore.body?.totalAmount),
    );
    const payBlocked = await api(`/sales/${sale5.body.id}/payments`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ amount: 100, paymentDate: today, paymentMethod: "cash" }),
    });
    expect("payment_blocked_on_voided", payBlocked.status === 400);

    // --- Paid sale financials unchanged ---
    const p6 = await mkProduct("paid", 2);
    const item6 = buildItem(p6.id, p6.name, "0.15", 1);
    const { sale: sale6 } = await createSale(owner, customerRec.body.id, item6);
    track(tracker, "sales", sale6.body?.id);
    const snap = await api(`/sales/${sale6.body.id}`, owner.cookie);
    await voidSale(owner.cookie, sale6.body.id);
    const afterSnap = await api(`/sales/${sale6.body.id}`, owner.cookie);
    expect(
      "financial_values_unchanged",
      parseFloat(afterSnap.body?.totalAmount) === parseFloat(snap.body?.totalAmount) &&
        parseFloat(afterSnap.body?.advancePaid) === parseFloat(snap.body?.advancePaid),
    );

    // --- Double restore guard ---
    const p7 = await mkProduct("double", 2);
    const item7 = buildItem(p7.id, p7.name, "0.15", 1);
    const { sale: sale7 } = await createSale(owner, customerRec.body.id, item7);
    track(tracker, "sales", sale7.body?.id);
    const q0 = (await api(`/products/${p7.id}`, owner.cookie)).body?.quantity;
    await voidSale(owner.cookie, sale7.body.id);
    const q1 = (await api(`/products/${p7.id}`, owner.cookie)).body?.quantity;
    await voidSale(owner.cookie, sale7.body.id);
    const q2 = (await api(`/products/${p7.id}`, owner.cookie)).body?.quantity;
    expect("no_double_restore", q1 === q0 + 1 && q2 === q1, `q0=${q0} q1=${q1} q2=${q2}`);

    // --- Exchange-confirmed sale cannot be voided ---
    const pEx = await mkProduct("ex-sold", 2);
    const pRepl = await mkProduct("ex-repl", 2);
    const exItem = buildItem(pEx.id, pEx.name, "0.15", 1);
    const { sale: saleEx } = await createSale(owner, customerRec.body.id, exItem);
    track(tracker, "sales", saleEx.body?.id);
    const exSaleId = saleEx.body.id;
    const stockAfterSale = (await api(`/products/${pEx.id}`, owner.cookie)).body?.quantity;
    const elig = await api(`/sales/${exSaleId}/exchange-eligibility`, owner.cookie);
    const returned = {
      originalSaleItemId: elig.body?.items?.[0]?.id ?? null,
      productId: pEx.id,
      metalType: "gold",
      quantity: 1,
      weight: "0.15",
      exchangeValue: elig.body?.items?.[0]?.suggestedExchangeValue ?? exItem.lineTotal,
      eligibilityConfirmed: true,
    };
    const repl = buildItem(pRepl.id, pRepl.name, "0.15", 1);
    const draft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: exSaleId,
        returnedItems: [returned],
        replacementItems: [{
          productId: pRepl.id,
          metalType: "gold",
          quantity: 1,
          weight: "0.15",
          purity: "22K",
          description: pRepl.name,
          metalRate: String(rate),
          metalValue: String(repl.metalValue),
          makingChargeType: "percentage",
          makingChargeValue: "20",
          makingChargeAmount: String(repl.makingChargeAmount),
          taxableValue: String(repl.taxableValue),
          gstAmount: String(repl.gstAmount),
          lineTotal: String(repl.lineTotal),
        }],
        originalValueUsed: returned.exchangeValue,
        replacementValue: repl.lineTotal,
      }),
    });
    track(tracker, "exchanges", draft.body?.id);
    const confirm = await api(`/exchanges/${draft.body.id}/confirm`, owner.cookie, { method: "POST" });
    expect("exchange_confirmed", confirm.status === 200);
    const voidEx = await voidSale(owner.cookie, exSaleId, "Should fail");
    expect("exchange_confirmed_blocks_void", voidEx.status === 409);
    const stockAfterFailedVoid = (await api(`/products/${pEx.id}`, owner.cookie)).body?.quantity;
    expect(
      "failed_void_no_extra_restore",
      stockAfterFailedVoid === stockAfterSale + 1,
      `expected ${stockAfterSale + 1} got ${stockAfterFailedVoid}`,
    );

    // --- Historical bill still accessible + voided flag for Bills UI ---
    const bills = await api("/bills", owner.cookie);
    const hist = (bills.body ?? []).find(
      (b) => (b.import_source ?? b.importSource) === `sale:${sale1Id}`,
    );
    expect("historical_invoice_accessible", !!hist);
    expect(
      "historical_bill_linked_voided",
      !!hist &&
        (hist.linkedSaleVoided === true || hist.linked_sale_voided === true) &&
        (hist.linkedSaleStatus === "voided" || hist.linked_sale_status === "voided") &&
        Number(hist.finalAmount ?? hist.final_amount) > 0,
      hist ? `status=${hist.linkedSaleStatus} voided=${hist.linkedSaleVoided}` : "missing hist",
    );
    const histDetail = await api(`/bills/${hist.id}`, owner.cookie);
    expect(
      "historical_bill_detail_linked_voided",
      histDetail.status === 200 &&
        (histDetail.body?.linkedSaleVoided === true || histDetail.body?.linked_sale_voided === true),
    );

    // --- Audit entry ---
    const audit = await api("/reports/audit-logs", owner.cookie);
    const entry = (audit.body ?? []).find(
      (a) => a.action === "sale_voided" && a.entity === "sale" && (a.entityId ?? a.entity_id) === sale1Id,
    );
    expect("audit_entry_created", !!entry && entry.details?.reason);

    // --- Void status visible ---
    const detail = await api(`/sales/${sale1Id}`, owner.cookie);
    expect(
      "void_status_visible",
      detail.body?.status === "voided" && (detail.body?.voidReason || detail.body?.void_reason),
    );

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\nSUMMARY: ${failed === 0 ? "ALL PASS" : `${failed} FAILED`}`);
    for (const c of checks) {
      console.log(`${c.name}: ${c.ok ? "PASS" : "FAIL"}`, c.detail ?? "");
    }
    if (failed > 0) process.exitCode = 1;
  } finally {
    await cleanupTracked(tracker, owner.cookie);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
