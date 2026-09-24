/**
 * E2E: Exchange integrity P0 fixes (void/exchange race + returned item validation).
 * Run: node scripts/e2e-exchange-integrity-p0.mjs
 */
import {
  api,
  cleanupTracked,
  createTracker,
  e2eBarcode,
  e2eMobile,
  e2eName,
  loginOwner,
  makeExpect,
  track,
  withDbClient,
  createProductWithStock,
} from "./e2e-helpers.mjs";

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

function buildReplacement(productId, name, netWeight, targetLineTotal) {
  const lineTotal = round(targetLineTotal ?? computeLine(netWeight).lineTotal);
  const taxable = round(lineTotal / 1.03);
  const gst = round(lineTotal - taxable);
  const metalValue = round(taxable / 1.2);
  const making = round(taxable - metalValue);
  return {
    productId,
    metalType: "gold",
    quantity: 1,
    weight: netWeight,
    purity: "22K",
    description: name,
    metalRate: String(rate),
    metalValue: String(metalValue),
    makingChargeType: "percentage",
    makingChargeValue: "20",
    makingChargeAmount: String(making),
    taxableValue: String(taxable),
    gstAmount: String(gst),
    lineTotal: String(lineTotal),
  };
}

function buildReturned(saleItem, quantity, exchangeValue) {
  return {
    originalSaleItemId: saleItem.id || null,
    productId: saleItem.productId,
    metalType: "gold",
    quantity,
    weight: String(saleItem.netWeight ?? "0.15"),
    exchangeValue,
    eligibilityConfirmed: true,
  };
}

async function createSale(owner, customerId, items) {
  const lineItems = Array.isArray(items) ? items : [items];
  const total = round(lineItems.reduce((a, it) => a + it.lineTotal, 0));
  const gst = round(lineItems.reduce((a, it) => a + it.gstAmount, 0));
  const sale = await api("/sales", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      customerId,
      saleDate: today,
      totalAmount: total,
      advancePaid: total,
      paymentMethod: "cash",
      metalRate: rate,
      gstAmount: gst,
      items: lineItems,
    }),
  });
  return sale;
}

async function createDraftExchange(owner, saleId, returnedItems, replacementItems, opts = {}) {
  const originalValue = round(
    (Array.isArray(returnedItems) ? returnedItems : [returnedItems]).reduce(
      (s, r) => s + parseFloat(String(r.exchangeValue ?? 0)),
      0,
    ),
  );
  const replacementValue = round(
    (Array.isArray(replacementItems) ? replacementItems : [replacementItems]).reduce(
      (s, r) => s + parseFloat(String(r.lineTotal ?? 0)),
      0,
    ),
  );
  return api("/exchanges", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      originalSaleId: saleId,
      exchangeDate: today,
      originalValueUsed: originalValue,
      replacementValue,
      returnedItems: Array.isArray(returnedItems) ? returnedItems : [returnedItems],
      replacementItems: Array.isArray(replacementItems) ? replacementItems : [replacementItems],
      ...opts,
    }),
  });
}

async function voidSale(cookie, saleId, reason = "E2E void attempt") {
  return api(`/sales/${saleId}/void`, cookie, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

async function stockMovementsForExchange(client, exchangeId) {
  const res = await client.query(
    `SELECT * FROM stock_movements WHERE entity_type = 'exchange' AND entity_id = $1 ORDER BY id`,
    [exchangeId],
  );
  return res.rows;
}

async function auditVoidCount(client, saleId) {
  const res = await client.query(
    `SELECT COUNT(*)::int AS c FROM audit_logs WHERE action = 'sale_voided' AND entity = 'sale' AND entity_id = $1`,
    [saleId],
  );
  return res.rows[0]?.c ?? 0;
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  const customer = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("P0 Ex Customer"), mobile: e2eMobile("6") }),
  });
  track(tracker, "customers", customer.body?.id);
  const customerId = customer.body.id;

  try {
    const mkProduct = async (suffix, qty = 5) => {
      const p = await createProductWithStock(owner.cookie, {
        name: e2eName(`P0 ${suffix}`),
        category: "rings",
        metalType: "gold",
        purity: "22K",
        weight: "0.15",
        grossWeight: "0.16",
        quantity: qty,
        barcode: e2eBarcode(`p0-${suffix}`),
      });
      track(tracker, "products", p.body?.id);
      return p.body;
    };

    // --- 1-5: draft exchange blocks void ---
    {
      const sold = await mkProduct("block-void-sold", 3);
      const repl = await mkProduct("block-void-repl", 3);
      const item = buildItem(sold.id, sold.name, "0.15", 1);
      const saleRes = await createSale(owner, customerId, item);
      track(tracker, "sales", saleRes.body?.id);
      const saleId = saleRes.body.id;
      const qtyBefore = (await api(`/products/${sold.id}`, owner.cookie)).body?.quantity;

      const elig = await api(`/sales/${saleId}/exchange-eligibility`, owner.cookie);
      const returned = buildReturned(elig.body.items[0], 1, elig.body.items[0].suggestedExchangeValue);
      const replacement = buildReplacement(repl.id, repl.name, "0.15", parseFloat(returned.exchangeValue));
      const draft = await createDraftExchange(owner, saleId, returned, replacement);
      track(tracker, "exchanges", draft.body?.id);
      expect("draft_exchange_created", draft.status === 201, `status=${draft.status}`);

      const voidBeforeCount = await withDbClient((c) => auditVoidCount(c, saleId));
      const voidAttempt = await voidSale(owner.cookie, saleId);
      expect("void_rejected_with_draft_exchange", voidAttempt.status === 409, `status=${voidAttempt.status} err=${voidAttempt.body?.error}`);
      expect(
        "void_error_message_clear",
        String(voidAttempt.body?.error ?? "").includes("associated exchange"),
      );

      const saleAfter = await api(`/sales/${saleId}`, owner.cookie);
      expect("sale_remains_active", saleAfter.body?.status !== "voided", `status=${saleAfter.body?.status}`);

      const qtyAfter = (await api(`/products/${sold.id}`, owner.cookie)).body?.quantity;
      expect("inventory_unchanged_after_void_attempt", qtyAfter === qtyBefore, `${qtyBefore}->${qtyAfter}`);

      const voidAfterCount = await withDbClient((c) => auditVoidCount(c, saleId));
      expect("no_void_audit_on_rejected_void", voidAfterCount === voidBeforeCount);
    }

    // --- 6-11: confirm rejected when sale voided (defensive path) ---
    {
      const sold = await mkProduct("voided-confirm-sold", 3);
      const repl = await mkProduct("voided-confirm-repl", 3);
      const item = buildItem(sold.id, sold.name, "0.15", 1);
      const saleRes = await createSale(owner, customerId, item);
      track(tracker, "sales", saleRes.body?.id);
      const saleId = saleRes.body.id;
      const qtyBefore = (await api(`/products/${sold.id}`, owner.cookie)).body?.quantity;
      const replQtyBefore = (await api(`/products/${repl.id}`, owner.cookie)).body?.quantity;

      const elig = await api(`/sales/${saleId}/exchange-eligibility`, owner.cookie);
      const returned = buildReturned(elig.body.items[0], 1, elig.body.items[0].suggestedExchangeValue);
      const replacement = buildReplacement(repl.id, repl.name, "0.15", parseFloat(returned.exchangeValue));
      const draft = await createDraftExchange(owner, saleId, returned, replacement);
      track(tracker, "exchanges", draft.body?.id);
      const exchangeId = draft.body.id;

      // Void is blocked while draft exists; simulate race outcome where sale became voided first.
      await withDbClient(async (c) => {
        await c.query(
          `UPDATE sales SET status = 'voided', voided_at = NOW(), void_reason = 'E2E simulated race' WHERE id = $1`,
          [saleId],
        );
      });

      const confirmAttempt = await api(`/exchanges/${exchangeId}/confirm`, owner.cookie, { method: "POST" });
      expect("confirm_rejected_for_voided_sale", confirmAttempt.status === 409, `status=${confirmAttempt.status}`);
      expect(
        "confirm_void_error_clear",
        String(confirmAttempt.body?.error ?? "").toLowerCase().includes("voided"),
      );

      const exAfter = await api(`/exchanges/${exchangeId}`, owner.cookie);
      expect("no_exchange_number_on_failed_confirm", !exAfter.body?.exchangeNumber);
      expect("exchange_stays_draft", exAfter.body?.status === "draft");

      const qtyAfter = (await api(`/products/${sold.id}`, owner.cookie)).body?.quantity;
      const replQtyAfter = (await api(`/products/${repl.id}`, owner.cookie)).body?.quantity;
      expect("sold_qty_unchanged_after_failed_confirm", qtyAfter === qtyBefore);
      expect("repl_qty_unchanged_after_failed_confirm", replQtyAfter === replQtyBefore);

      const movCount = await withDbClient((c) => stockMovementsForExchange(c, exchangeId));
      expect("no_movements_on_failed_confirm", movCount.length === 0, `count=${movCount.length}`);
    }

    // --- 12-16: wrong product rejected ---
    {
      const sold = await mkProduct("wrong-prod-a", 3);
      const notSold = await mkProduct("wrong-prod-b", 3);
      const repl = await mkProduct("wrong-prod-repl", 3);
      const item = buildItem(sold.id, sold.name, "0.15", 1);
      const saleRes = await createSale(owner, customerId, item);
      track(tracker, "sales", saleRes.body?.id);
      const saleId = saleRes.body.id;
      const qtyBefore = (await api(`/products/${sold.id}`, owner.cookie)).body?.quantity;

      const elig = await api(`/sales/${saleId}/exchange-eligibility`, owner.cookie);
      const badReturned = buildReturned(
        { id: null, productId: notSold.id, netWeight: "0.15" },
        1,
        elig.body.items[0].suggestedExchangeValue,
      );
      const replacement = buildReplacement(repl.id, repl.name, "0.15", parseFloat(String(badReturned.exchangeValue)));
      const draft = await createDraftExchange(owner, saleId, badReturned, replacement);
      track(tracker, "exchanges", draft.body?.id);

      const confirmBad = await api(`/exchanges/${draft.body.id}/confirm`, owner.cookie, { method: "POST" });
      expect("wrong_product_rejected", confirmBad.status === 409, `status=${confirmBad.status}`);

      const exAfter = await api(`/exchanges/${draft.body.id}`, owner.cookie);
      expect("no_number_wrong_product", !exAfter.body?.exchangeNumber);

      const qtyAfter = (await api(`/products/${sold.id}`, owner.cookie)).body?.quantity;
      expect("inventory_unchanged_wrong_product", qtyAfter === qtyBefore);

      const movCount = await withDbClient((c) => stockMovementsForExchange(c, draft.body.id));
      expect("no_movements_wrong_product", movCount.length === 0);
    }

    // --- 17-23: multi-item quantity validation ---
    {
      const prodA = await mkProduct("multi-a", 5);
      const prodB = await mkProduct("multi-b", 5);
      const repl = await mkProduct("multi-repl", 5);
      const items = [
        buildItem(prodA.id, prodA.name, "0.15", 1),
        buildItem(prodB.id, prodB.name, "0.12", 2),
      ];
      const saleRes = await createSale(owner, customerId, items);
      track(tracker, "sales", saleRes.body?.id);
      const saleId = saleRes.body.id;

      const elig = await api(`/sales/${saleId}/exchange-eligibility`, owner.cookie);
      const itemA = elig.body.items.find((it) => it.productId === prodA.id);
      const itemB = elig.body.items.find((it) => it.productId === prodB.id);
      expect("multi_sale_items_loaded", !!itemA && !!itemB);

      const mkRepl = (value) => buildReplacement(repl.id, repl.name, "0.15", value);

      // Valid: A x1 + B x1
      {
        const retA = buildReturned(itemA, 1, itemA.suggestedExchangeValue);
        const retB = buildReturned(itemB, 1, round(itemB.suggestedExchangeValue / 2));
        const draft = await createDraftExchange(owner, saleId, [retA, retB], mkRepl(retA.exchangeValue + retB.exchangeValue));
        track(tracker, "exchanges", draft.body?.id);
        const ok = await api(`/exchanges/${draft.body.id}/confirm`, owner.cookie, { method: "POST" });
        expect("multi_valid_a1_b1", ok.status === 200 && !!ok.body?.exchangeNumber, ok.body?.error ?? "");
      }

      // Valid: B x2 on fresh sale
      {
        const sale2 = await createSale(owner, customerId, items);
        track(tracker, "sales", sale2.body?.id);
        const elig2 = await api(`/sales/${sale2.body.id}/exchange-eligibility`, owner.cookie);
        const bLine = elig2.body.items.find((it) => it.productId === prodB.id);
        const retB2 = buildReturned(bLine, 2, bLine.suggestedExchangeValue);
        const draft2 = await createDraftExchange(owner, sale2.body.id, retB2, mkRepl(retB2.exchangeValue));
        track(tracker, "exchanges", draft2.body?.id);
        const ok2 = await api(`/exchanges/${draft2.body.id}/confirm`, owner.cookie, { method: "POST" });
        expect("multi_valid_b2", ok2.status === 200, ok2.body?.error ?? "");
      }

      // Invalid: A x2
      {
        const sale3 = await createSale(owner, customerId, items);
        track(tracker, "sales", sale3.body?.id);
        const elig3 = await api(`/sales/${sale3.body.id}/exchange-eligibility`, owner.cookie);
        const aLine = elig3.body.items.find((it) => it.productId === prodA.id);
        const retA2 = buildReturned(aLine, 2, aLine.suggestedExchangeValue);
        const draft3 = await createDraftExchange(owner, sale3.body.id, retA2, mkRepl(retA2.exchangeValue));
        track(tracker, "exchanges", draft3.body?.id);
        const bad = await api(`/exchanges/${draft3.body.id}/confirm`, owner.cookie, { method: "POST" });
        expect("multi_invalid_a2", bad.status === 409, bad.body?.error ?? "");
        expect("multi_invalid_a2_no_number", !(await api(`/exchanges/${draft3.body.id}`, owner.cookie)).body?.exchangeNumber);
      }

      // Invalid: B x3
      {
        const sale4 = await createSale(owner, customerId, items);
        track(tracker, "sales", sale4.body?.id);
        const elig4 = await api(`/sales/${sale4.body.id}/exchange-eligibility`, owner.cookie);
        const bLine = elig4.body.items.find((it) => it.productId === prodB.id);
        const retB3 = buildReturned(bLine, 3, bLine.suggestedExchangeValue);
        const draft4 = await createDraftExchange(owner, sale4.body.id, retB3, mkRepl(retB3.exchangeValue));
        track(tracker, "exchanges", draft4.body?.id);
        const bad = await api(`/exchanges/${draft4.body.id}/confirm`, owner.cookie, { method: "POST" });
        expect("multi_invalid_b3", bad.status === 409, bad.body?.error ?? "");
      }
    }

    // --- 24-25: successful movements + failed attempts ---
    {
      const sold = await mkProduct("ledger-sold", 4);
      const repl = await mkProduct("ledger-repl", 4);
      const item = buildItem(sold.id, sold.name, "0.15", 1);
      const saleRes = await createSale(owner, customerId, item);
      track(tracker, "sales", saleRes.body?.id);
      const saleId = saleRes.body.id;
      const soldQtyAfterSale = (await api(`/products/${sold.id}`, owner.cookie)).body?.quantity;

      const elig = await api(`/sales/${saleId}/exchange-eligibility`, owner.cookie);
      const returned = buildReturned(elig.body.items[0], 1, elig.body.items[0].suggestedExchangeValue);
      const replacement = buildReplacement(repl.id, repl.name, "0.15", parseFloat(returned.exchangeValue));
      const draft = await createDraftExchange(owner, saleId, returned, replacement);
      track(tracker, "exchanges", draft.body?.id);
      const exchangeId = draft.body.id;

      const confirmOk = await api(`/exchanges/${exchangeId}/confirm`, owner.cookie, { method: "POST" });
      expect("ledger_success_confirm", confirmOk.status === 200);

      const movements = await withDbClient((c) => stockMovementsForExchange(c, exchangeId));
      expect("ledger_success_has_movements", movements.length >= 2, `count=${movements.length}`);

      const returnMov = movements.find((m) => m.movement_type === "exchange_return" && m.product_id === sold.id);
      const replMov = movements.find((m) => m.movement_type === "exchange_replacement" && m.product_id === repl.id);
      expect("ledger_return_before_delta_after", !!returnMov && returnMov.quantity_before === soldQtyAfterSale && returnMov.quantity_delta === 1 && returnMov.quantity_after === soldQtyAfterSale + 1);
      expect("ledger_repl_before_delta_after", !!replMov && replMov.quantity_delta === -1 && replMov.quantity_after === replMov.quantity_before - 1);

      // Failed attempt on another draft with invalid qty
      const sale2 = await createSale(owner, customerId, buildItem(sold.id, sold.name, "0.15", 1));
      track(tracker, "sales", sale2.body?.id);
      const elig2 = await api(`/sales/${sale2.body.id}/exchange-eligibility`, owner.cookie);
      const badRet = buildReturned(elig2.body.items[0], 5, elig2.body.items[0].suggestedExchangeValue);
      const draftFail = await createDraftExchange(owner, sale2.body.id, badRet, replacement);
      track(tracker, "exchanges", draftFail.body?.id);
      const failId = draftFail.body.id;
      const failConfirm = await api(`/exchanges/${failId}/confirm`, owner.cookie, { method: "POST" });
      expect("ledger_fail_confirm_rejected", failConfirm.status === 409);
      const failMov = await withDbClient((c) => stockMovementsForExchange(c, failId));
      expect("ledger_fail_no_movements", failMov.length === 0);
    }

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
