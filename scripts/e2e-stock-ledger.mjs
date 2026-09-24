/**
 * E2E: Stock + material movement ledger (I3) + dashboard voided-sales fix.
 * Run: node scripts/e2e-stock-ledger.mjs
 */
import { api, cleanupTracked, createTracker, e2eBarcode, e2eMobile, e2eName, loginOwner, makeExpect, track, withDbClient, createProductWithStock } from "./e2e-helpers.mjs";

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

async function stockMovements(client, entityType, entityId) {
  const res = await client.query(
    `SELECT * FROM stock_movements WHERE entity_type = $1 AND entity_id = $2 ORDER BY id`,
    [entityType, entityId],
  );
  return res.rows;
}

async function materialMovements(client, entityType, entityId) {
  const res = await client.query(
    `SELECT * FROM material_lot_movements WHERE entity_type = $1 AND entity_id = $2 ORDER BY id`,
    [entityType, entityId],
  );
  return res.rows;
}

async function auditFor(client, action, entity, entityId) {
  const res = await client.query(
    `SELECT * FROM audit_logs WHERE action = $1 AND entity = $2 AND entity_id = $3 ORDER BY id DESC LIMIT 1`,
    [action, entity, entityId],
  );
  return res.rows[0] ?? null;
}

function integrityQty(row) {
  return row.quantity_before + row.quantity_delta === row.quantity_after;
}

function integrityWeight(row) {
  const before = parseFloat(row.weight_before);
  const delta = parseFloat(row.weight_delta);
  const after = parseFloat(row.weight_after);
  return Math.abs(before + delta - after) < 0.001;
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  try {
    const cust = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Ledger Customer"), mobile: e2eMobile("7") }),
    });
    track(tracker, "customers", cust.body?.id);

    const p1 = await createProductWithStock(owner.cookie, {
        name: e2eName("Ledger Ring A"),
        category: "rings",
        weight: "0.12",
        purity: "22K",
        quantity: 5,
        barcode: e2eBarcode("LED-A"),
        metal_type: "gold",
      });
    track(tracker, "products", p1.body?.id);

    const p2 = await createProductWithStock(owner.cookie, {
        name: e2eName("Ledger Ring B"),
        category: "rings",
        weight: "0.10",
        purity: "22K",
        quantity: 3,
        barcode: e2eBarcode("LED-B"),
        metal_type: "gold",
      });
    track(tracker, "products", p2.body?.id);

    const item1 = buildItem(p1.body.id, p1.body.name, "0.12", 1);
    const saleRes = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: cust.body.id,
        saleDate: today,
        totalAmount: item1.lineTotal,
        advancePaid: item1.lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: item1.gstAmount,
        items: [item1],
      }),
    });
    track(tracker, "sales", saleRes.body?.id);
    const saleId = saleRes.body?.id;

    await withDbClient(async (client) => {
      const moves = await stockMovements(client, "sale", saleId);
      expect("sale_creates_negative_movement", moves.length === 1 && moves[0].movement_type === "sale" && moves[0].quantity_delta < 0);
      expect("single_item_before_after", moves[0].quantity_before === 5 && moves[0].quantity_after === 4);
      expect("product_movement_integrity", integrityQty(moves[0]));
      expect("sale_audit_entry", !!(await auditFor(client, "sale_created", "sale", saleId)));
    });

    const itemA = buildItem(p1.body.id, p1.body.name, "0.12", 1);
    const itemB = buildItem(p2.body.id, p2.body.name, "0.10", 1);
    const multiTotal = round(itemA.lineTotal + itemB.lineTotal);
    const multiGst = round(itemA.gstAmount + itemB.gstAmount);
    const multiSale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: cust.body.id,
        saleDate: today,
        totalAmount: multiTotal,
        advancePaid: multiTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: multiGst,
        items: [itemA, itemB],
      }),
    });
    track(tracker, "sales", multiSale.body?.id);

    await withDbClient(async (client) => {
      const moves = await stockMovements(client, "sale", multiSale.body.id);
      const productIds = new Set(moves.map((m) => m.product_id));
      expect("multi_item_one_row_per_product", moves.length === 2 && productIds.size === 2);
    });

    await api(`/sales/${saleId}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "Ledger void test" }),
    });

    await withDbClient(async (client) => {
      const voidMoves = await stockMovements(client, "sale", saleId).then((rows) =>
        rows.filter((r) => r.movement_type === "sale_void"),
      );
      expect("void_creates_positive_movement", voidMoves.length === 1 && voidMoves[0].quantity_delta === 1);
      const all = await stockMovements(client, "sale", saleId);
      const net = all.reduce((s, r) => s + r.quantity_delta, 0);
      expect("sale_void_net_zero", net === 0);
      expect("void_audit_entry", !!(await auditFor(client, "sale_voided", "sale", saleId)));

      const dupVoid = await api(`/sales/${saleId}/void`, owner.cookie, {
        method: "POST",
        body: JSON.stringify({ reason: "Duplicate" }),
      });
      expect("duplicate_void_rejected", dupVoid.status === 409 || dupVoid.status === 400);
      const voidAfter = await stockMovements(client, "sale", saleId).then((rows) =>
        rows.filter((r) => r.movement_type === "sale_void"),
      );
      expect("duplicate_void_no_extra_movement", voidAfter.length === 1);
    });

    const dashSaleItem = buildItem(p1.body.id, p1.body.name, "0.12", 1);
    const dashSale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: cust.body.id,
        saleDate: today,
        totalAmount: dashSaleItem.lineTotal,
        advancePaid: dashSaleItem.lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: dashSaleItem.gstAmount,
        items: [dashSaleItem],
      }),
    });
    track(tracker, "sales", dashSale.body?.id);
    const dashAfterSale = await api("/dashboard/summary", owner.cookie);
    const revenueAfterSale = dashAfterSale.body?.totalRevenue ?? 0;
    expect(
      "dashboard_includes_active_sale",
      revenueAfterSale >= dashSaleItem.lineTotal - 0.02,
    );

    await api(`/sales/${dashSale.body.id}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "Dashboard exclusion test" }),
    });
    const dashAfterVoid = await api("/dashboard/summary", owner.cookie);
    const revenueAfterVoid = dashAfterVoid.body?.totalRevenue ?? 0;
    expect(
      "dashboard_excludes_voided_sales",
      Math.abs(revenueAfterVoid - (revenueAfterSale - dashSaleItem.lineTotal)) < 0.02,
      `afterSale=${revenueAfterSale} afterVoid=${revenueAfterVoid} saleAmt=${dashSaleItem.lineTotal}`,
    );

    const pEx = await createProductWithStock(owner.cookie, {
        name: e2eName("Exchange Sold"),
        category: "rings",
        weight: "0.15",
        purity: "22K",
        quantity: 1,
        barcode: e2eBarcode("EX-SOLD"),
        metal_type: "gold",
      });
    track(tracker, "products", pEx.body?.id);
    const pRepl = await createProductWithStock(owner.cookie, {
        name: e2eName("Exchange Repl"),
        category: "rings",
        weight: "0.15",
        purity: "22K",
        quantity: 2,
        barcode: e2eBarcode("EX-REPL"),
        metal_type: "gold",
      });
    track(tracker, "products", pRepl.body?.id);

    const exItem = buildItem(pEx.body.id, pEx.body.name, "0.15");
    const exSale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: cust.body.id,
        saleDate: today,
        totalAmount: exItem.lineTotal,
        advancePaid: exItem.lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: exItem.gstAmount,
        items: [exItem],
      }),
    });
    track(tracker, "sales", exSale.body?.id);
    const saleDetail = await api(`/sales/${exSale.body.id}`, owner.cookie);
    const saleItem = (saleDetail.body?.items ?? [])[0];
    const returned = {
      originalSaleItemId: saleItem?.id,
      productId: pEx.body.id,
      metalType: "gold",
      quantity: 1,
      weight: "0.15",
      exchangeValue: exItem.lineTotal,
      eligibilityConfirmed: true,
    };
    const repl = computeLine("0.15");
    const draft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: exSale.body.id,
        returnedItems: [returned],
        replacementItems: [{
          productId: pRepl.body.id,
          metalType: "gold",
          quantity: 1,
          weight: "0.15",
          purity: "22K",
          description: pRepl.body.name,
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
    expect("exchange_confirm_ok", confirm.status === 200);

    await withDbClient(async (client) => {
      const moves = await stockMovements(client, "exchange", draft.body.id);
      const ret = moves.find((m) => m.movement_type === "exchange_return");
      const rep = moves.find((m) => m.movement_type === "exchange_replacement");
      expect("exchange_return_positive", ret && ret.quantity_delta > 0);
      expect("exchange_replacement_negative", rep && rep.quantity_delta < 0);
      expect("exchange_audit_entry", !!(await auditFor(client, "exchange_confirmed", "exchange", draft.body.id)));
    });

    const restockBase = await createProductWithStock(owner.cookie, {
        name: e2eName("Restock Target"),
        category: "rings",
        weight: "0.08",
        purity: "22K",
        quantity: 1,
        barcode: e2eBarcode("RESTOCK"),
        metal_type: "gold",
      });
    track(tracker, "products", restockBase.body?.id);

    const purchaseLine = {
      intakeType: "restock",
      metalType: "gold",
      purity: "22K",
      pcs: 2,
      productId: restockBase.body.id,
      netWeight: "0.08",
      metalRate: "65000",
      metalValue: 10400,
      makingChargeType: "fixed",
      makingChargeValue: "0",
      makingChargeAmount: 0,
      gstAmount: 0,
      lineTotal: 10400,
      description: e2eName("Restock line"),
    };
    const purchase = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Ledger Supplier"),
        supplierMobile: e2eMobile("6"),
        totalAmount: 10400,
        amountPaid: 10400,
        items: [purchaseLine],
      }),
    });
    track(tracker, "purchases", purchase.body?.id);

    await withDbClient(async (client) => {
      const moves = await stockMovements(client, "purchase", purchase.body.id);
      const restock = moves.find((m) => m.movement_type === "purchase_restock");
      expect("purchase_restock_positive", restock && restock.quantity_delta === 2);
      expect("purchase_audit_entry", !!(await auditFor(client, "purchase_created", "purchase", purchase.body.id)));
    });

    const matPurchaseLine = {
      intakeType: "material",
      metalType: "gold",
      purity: "22K",
      pcs: 2,
      netWeight: "5",
      metalRate: "65000",
      metalValue: 650000,
      makingChargeType: "fixed",
      makingChargeValue: "0",
      makingChargeAmount: 0,
      gstAmount: 0,
      lineTotal: 650000,
      description: e2eName("Material 2x5g"),
      item_type_key: "jhumka",
    };
    const matPurchase = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Material Supplier"),
        supplierMobile: e2eMobile("5"),
        totalAmount: 650000,
        amountPaid: 650000,
        items: [matPurchaseLine],
      }),
    });
    track(tracker, "purchases", matPurchase.body?.id);
    const lotId = matPurchase.body?.items?.[0]?.material_lot_id ?? matPurchase.body?.items?.[0]?.materialLotId;

    await withDbClient(async (client) => {
      const moves = await materialMovements(client, "purchase", matPurchase.body.id);
      expect("material_purchase_10g", moves.length === 1 && parseFloat(moves[0].weight_delta) === 10);
      expect("material_movement_integrity", integrityWeight(moves[0]));
    });

    const refine = await api("/material-refinements", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        materialLotId: lotId,
        inputWeight: 4,
        outputWeight: 3.8,
        outputPurity: "22K",
      }),
    });
    const refinementId = refine.body?.id;

    await withDbClient(async (client) => {
      const moves = await materialMovements(client, "material_refinement", refinementId);
      const input = moves.find((m) => m.movement_type === "refinement_input");
      const output = moves.find((m) => m.movement_type === "refinement_output");
      expect("refinement_input_negative", input && parseFloat(input.weight_delta) < 0);
      expect("refinement_output_positive", output && parseFloat(output.weight_delta) > 0);
      expect("refinement_audit_entry", !!(await auditFor(client, "material_refinement_created", "material_refinement", refinementId)));
    });

    const finished = await api("/material-finished-products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        materialLotId: lotId,
        name: e2eName("Finished From Lot"),
        item_type_key: "haar",
        category: "necklaces",
        metal_type: "gold",
        purity: "22K",
        weight: 2.5,
        quantity: 2,
      }),
    });
    track(tracker, "products", finished.body?.id);

    await withDbClient(async (client) => {
      const matMoves = await materialMovements(client, "material_finished_product", finished.body.id);
      const stockMoves = await stockMovements(client, "material_finished_product", finished.body.id);
      expect("finished_consumes_qty_x_weight", matMoves.length === 1 && parseFloat(matMoves[0].weight_delta) === -5);
      expect("finished_creates_stock", stockMoves.length === 1 && stockMoves[0].quantity_delta === 2);
      expect("finished_audit_entry", !!(await auditFor(client, "material_finished_product_created", "product", finished.body.id)));
    });

    await withDbClient(async (client) => {
      const maxBefore = await client.query(`SELECT COALESCE(MAX(id), 0)::int AS m FROM sales`);
      const maxSaleIdBefore = maxBefore.rows[0].m;

      const failItem = buildItem(p1.body.id, p1.body.name, "0.12", 999);
      const failSale = await api("/sales", owner.cookie, {
        method: "POST",
        body: JSON.stringify({
          customerId: cust.body.id,
          saleDate: today,
          totalAmount: failItem.lineTotal,
          advancePaid: failItem.lineTotal,
          paymentMethod: "cash",
          metalRate: rate,
          gstAmount: failItem.gstAmount,
          items: [failItem],
        }),
      });
      expect("failed_sale_rejected", failSale.status === 400);

      const maxAfter = await client.query(`SELECT COALESCE(MAX(id), 0)::int AS m FROM sales`);
      expect("failed_sale_no_new_row", maxAfter.rows[0].m === maxSaleIdBefore);

      const orphanMoves = await client.query(
        `SELECT COUNT(*)::int AS c FROM stock_movements WHERE entity_type = 'sale' AND entity_id > $1`,
        [maxSaleIdBefore],
      );
      expect("failed_operation_no_orphan_ledger", orphanMoves.rows[0].c === 0);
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
