/**
 * E2E: Exchange draft create rolls back when item insert fails.
 * Run: node scripts/e2e-exchange-draft-transaction.mjs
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
  withDbClient,
} from "./e2e-helpers.mjs";

const rate = 125000;
const today = new Date().toISOString().split("T")[0];
const round = (v) => Math.round(v * 100) / 100;

function computeLine(netWeight, mcPct = 20) {
  const net = parseFloat(netWeight);
  const metalValue = rate * net;
  const making = (metalValue * mcPct) / 100;
  const taxable = metalValue + making;
  const gst = taxable * 0.03;
  return {
    metalValue: round(metalValue),
    makingChargeAmount: round(making),
    taxableValue: round(taxable),
    gstAmount: round(gst),
    lineTotal: round(taxable + gst),
  };
}

function buildSaleItem(productId, name, netWeight) {
  const c = computeLine(netWeight);
  return {
    productId,
    pcs: 1,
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

function buildReplacement(productId, name, netWeight) {
  const c = computeLine(netWeight);
  return {
    productId,
    metalType: "gold",
    quantity: 1,
    weight: netWeight,
    purity: "22K",
    description: name,
    metalRate: String(rate),
    metalValue: String(c.metalValue),
    makingChargeType: "percentage",
    makingChargeValue: "20",
    makingChargeAmount: String(c.makingChargeAmount),
    taxableValue: String(c.taxableValue),
    gstAmount: String(c.gstAmount),
    lineTotal: String(c.lineTotal),
  };
}

function buildReturned(saleItem, exchangeValue) {
  return {
    originalSaleItemId: saleItem.id,
    productId: saleItem.productId,
    metalType: "gold",
    quantity: 1,
    weight: String(saleItem.netWeight ?? "0.12"),
    exchangeValue,
    eligibilityConfirmed: true,
  };
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  try {
    const cust = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Ex Draft Cust"), mobile: e2eMobile("2") }),
    });
    track(tracker, "customers", cust.body?.id);

    const sold = await createProductWithStock(owner.cookie, {
      name: e2eName("Ex Draft Sold"),
      category: "rings",
      weight: "0.12",
      purity: "22K",
      quantity: 2,
      barcode: e2eBarcode("EX-DRAFT-SOLD"),
      metal_type: "gold",
    });
    track(tracker, "products", sold.body?.id);

    const replacement = await createProductWithStock(owner.cookie, {
      name: e2eName("Ex Draft Repl"),
      category: "rings",
      weight: "0.12",
      purity: "22K",
      quantity: 2,
      barcode: e2eBarcode("EX-DRAFT-REPL"),
      metal_type: "gold",
    });
    track(tracker, "products", replacement.body?.id);

    const saleItem = buildSaleItem(sold.body.id, sold.body.name, "0.12");
    const sale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: cust.body.id,
        saleDate: today,
        totalAmount: saleItem.lineTotal,
        advancePaid: saleItem.lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: saleItem.gstAmount,
        items: [saleItem],
      }),
    });
    track(tracker, "sales", sale.body?.id);
    expect("01_sale_ok", sale.status === 201);

    const elig = await api(`/sales/${sale.body.id}/exchange-eligibility`, owner.cookie);
    const returnedItem = elig.body?.items?.[0];
    expect("02_eligibility", returnedItem?.id != null);
    const originalValue = returnedItem.suggestedExchangeValue;
    const repl = buildReplacement(replacement.body.id, replacement.body.name, "0.12");

    const goodDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: sale.body.id,
        exchangeDate: today,
        originalValueUsed: originalValue,
        replacementValue: parseFloat(repl.lineTotal),
        returnedItems: [buildReturned(returnedItem, originalValue)],
        replacementItems: [repl],
      }),
    });
    track(tracker, "exchanges", goodDraft.body?.id);
    expect("03_draft_created", goodDraft.status === 201 && goodDraft.body?.status === "draft", `status=${goodDraft.status} err=${goodDraft.body?.error ?? ""}`);

    await withDbClient(async (client) => {
      const ret = await client.query(
        "SELECT COUNT(*)::int AS cnt FROM exchange_returned_items WHERE exchange_id = $1",
        [goodDraft.body.id],
      );
      const replCount = await client.query(
        "SELECT COUNT(*)::int AS cnt FROM exchange_replacement_items WHERE exchange_id = $1",
        [goodDraft.body.id],
      );
      expect("04_returned_items", ret.rows[0]?.cnt === 1);
      expect("05_replacement_items", replCount.rows[0]?.cnt === 1);
    });

    const beforeCount = await withDbClient(async (client) => {
      const { rows } = await client.query("SELECT COUNT(*)::int AS cnt FROM exchanges WHERE status = 'draft'");
      return rows[0]?.cnt ?? 0;
    });

    const badDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: sale.body.id,
        exchangeDate: today,
        originalValueUsed: originalValue,
        replacementValue: parseFloat(repl.lineTotal),
        returnedItems: [{
          originalSaleItemId: returnedItem.id,
          productId: 999999999,
          metalType: "gold",
          quantity: 1,
          weight: "0.12",
          exchangeValue: originalValue,
          eligibilityConfirmed: true,
        }],
        replacementItems: [repl],
      }),
    });
    expect("06_invalid_draft_fails", badDraft.status >= 400, `status=${badDraft.status}`);

    await withDbClient(async (client) => {
      const { rows } = await client.query("SELECT COUNT(*)::int AS cnt FROM exchanges WHERE status = 'draft'");
      expect("07_no_orphan_draft", rows[0]?.cnt === beforeCount, `before=${beforeCount} after=${rows[0]?.cnt}`);
      const orphanRet = await client.query(
        "SELECT COUNT(*)::int AS cnt FROM exchange_returned_items WHERE product_id = 999999999",
      );
      expect("08_no_orphan_items", orphanRet.rows[0]?.cnt === 0);
    });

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
