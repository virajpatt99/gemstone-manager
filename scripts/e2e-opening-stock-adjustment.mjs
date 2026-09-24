/**
 * E2E: Opening Stock + Stock Adjustment (approved design).
 * Run: node scripts/e2e-opening-stock-adjustment.mjs
 */
import {
  api,
  cleanupTracked,
  createProductWithStock,
  createTracker,
  e2eBarcode,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
  makeExpect,
  track,
  withDbClient,
} from "./e2e-helpers.mjs";

const today = new Date().toISOString().split("T")[0];
const rate = 125000;

function integrityQty(row) {
  return row.quantity_before + row.quantity_delta === row.quantity_after;
}

function integrityWeight(row) {
  const b = parseFloat(row.weight_before);
  const d = parseFloat(row.weight_delta);
  const a = parseFloat(row.weight_after);
  return Math.abs(b + d - a) < 0.001;
}

async function createRoleUser(ownerCookie, role, label) {
  const mobile = e2eMobile(role === "manager" ? "5" : role === "worker" ? "6" : "8");
  const res = await api("/users", ownerCookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName(label), mobile, pin: "1234", role }),
  });
  return { res, mobile };
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  const mgr = await createRoleUser(owner.cookie, "manager", "OS Manager");
  track(tracker, "users", mgr.res.body?.id);
  const mgrSession = await login(mgr.mobile, "1234");

  const wrk = await createRoleUser(owner.cookie, "worker", "OS Worker");
  track(tracker, "users", wrk.res.body?.id);
  const wrkSession = await login(wrk.mobile, "1234");

  const custRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("OS Customer"), mobile: e2eMobile("7") }),
  });
  track(tracker, "customers", custRec.body?.id);
  await api(`/customers/${custRec.body.id}/create-account`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ pin: "5678" }),
  });
  const custSession = await login(custRec.body.mobile, "5678");

  try {
    // --- PRODUCT OPENING (1-11) ---
    const pOpen = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Opening Ring"),
        category: "rings",
        weight: "0.12",
        purity: "22K",
        quantity: 0,
        barcode: e2eBarcode("OS-OPEN"),
        metal_type: "gold",
      }),
    });
    track(tracker, "products", pOpen.body?.id);
    expect("1_owner_creates_opening", pOpen.status === 201);

    const idemKey = `e2e-os-${Date.now()}`;
    const opening = await api("/opening-stock", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        productId: pOpen.body.id,
        quantity: 5,
        reason: "Pre-system inventory",
        idempotencyKey: idemKey,
      }),
    });
    expect("2_quantity_increases", opening.status === 201);
    const afterOpen = await api(`/products/${pOpen.body.id}`, owner.cookie);
    expect("2_qty_is_5", afterOpen.body?.quantity === 5);

    await withDbClient(async (client) => {
      const moves = await client.query(
        "SELECT * FROM stock_movements WHERE entity_type = 'opening_stock' AND product_id = $1 ORDER BY id DESC LIMIT 1",
        [pOpen.body.id],
      );
      expect("3_opening_ledger_row", moves.rows.length === 1 && moves.rows[0].movement_type === "opening_stock");
      expect("4_ledger_integrity", integrityQty(moves.rows[0]));
      const audit = await client.query(
        "SELECT * FROM audit_logs WHERE action = 'opening_stock_created' AND entity_id = $1 ORDER BY id DESC LIMIT 1",
        [pOpen.body.id],
      );
      expect("5_audit_created", audit.rows.length === 1);
    });

    const dupOpen = await api("/opening-stock", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ productId: pOpen.body.id, quantity: 1, reason: "Duplicate attempt" }),
    });
    expect("6_duplicate_opening_blocked", dupOpen.status === 400);

    const pMgr = await api("/products", mgrSession.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Mgr Opening"),
        category: "rings",
        weight: "0.10",
        purity: "22K",
        quantity: 0,
        barcode: e2eBarcode("OS-MGR"),
        metal_type: "gold",
      }),
    });
    track(tracker, "products", pMgr.body?.id);
    const mgrOpen = await api("/opening-stock", mgrSession.cookie, {
      method: "POST",
      body: JSON.stringify({ productId: pMgr.body.id, quantity: 2, reason: "Manager opening stock" }),
    });
    expect("7_manager_allowed", mgrOpen.status === 201);

    const wrkOpen = await api("/opening-stock", wrkSession.cookie, {
      method: "POST",
      body: JSON.stringify({ productId: pMgr.body.id, quantity: 1, reason: "Worker blocked" }),
    });
    expect("8_worker_403", wrkOpen.status === 403);

    const custOpen = await api("/opening-stock", custSession.cookie, {
      method: "POST",
      body: JSON.stringify({ productId: pMgr.body.id, quantity: 1, reason: "Customer blocked" }),
    });
    expect("9_customer_403", custOpen.status === 403);

    const replay = await api("/opening-stock", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        productId: pOpen.body.id,
        quantity: 99,
        reason: "Replay",
        idempotencyKey: idemKey,
      }),
    });
    expect("10_idempotency_replay", replay.status === 200 && replay.body?.reference === opening.body?.reference);
    const afterReplay = await api(`/products/${pOpen.body.id}`, owner.cookie);
    expect("10_no_double_add", afterReplay.body?.quantity === 5);

    // Material-origin product blocked
    const matLine = {
      intakeType: "material",
      metalType: "gold",
      purity: "22K",
      pcs: 1,
      netWeight: "0.15",
      grossWeight: "0.16",
      metalRate: "65000",
      metalValue: 9750,
      makingChargeType: "fixed",
      makingChargeValue: "0",
      makingChargeAmount: 0,
      gstAmount: 0,
      lineTotal: 9750,
      description: e2eName("Mat Origin"),
      item_type_key: "jhumka",
    };
    const matPurchase = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Mat Seller"),
        totalAmount: matLine.lineTotal,
        gstAmount: 0,
        amountPaid: matLine.lineTotal,
        items: [matLine],
      }),
    });
    track(tracker, "purchases", matPurchase.body?.id);
    const matLotId = matPurchase.body?.items?.[0]?.material_lot_id;
    const matProduct = await api("/material-finished-products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        materialLotId: matLotId,
        name: e2eName("Mat Product"),
        category: "earrings",
        metal_type: "gold",
        purity: "22K",
        weight: 0.14,
        quantity: 1,
      }),
    });
    track(tracker, "products", matProduct.body?.id);
    const matOpenBlocked = await api("/opening-stock", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        productId: matProduct.body.id,
        quantity: 1,
        reason: "Should fail material origin",
      }),
    });
    expect("11_material_origin_blocked", matOpenBlocked.status === 400);

    // --- LEGACY BACKFILL (12-16) ---
    const legacy = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Legacy Product"),
        category: "rings",
        weight: "0.11",
        purity: "22K",
        quantity: 0,
        barcode: e2eBarcode("OS-LEG"),
        metal_type: "gold",
      }),
    });
    track(tracker, "products", legacy.body?.id);
    await withDbClient(async (client) => {
      await client.query("UPDATE products SET quantity = 7 WHERE id = $1", [legacy.body.id]);
    });
    const backfill = await api(`/opening-stock/backfill/${legacy.body.id}`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "Legacy inventory reconciliation" }),
    });
    expect("12_legacy_backfill", backfill.status === 201);
    const afterBackfill = await api(`/products/${legacy.body.id}`, owner.cookie);
    expect("13_backfill_no_qty_change", afterBackfill.body?.quantity === 7);
    await withDbClient(async (client) => {
      const moves = await client.query(
        "SELECT * FROM stock_movements WHERE product_id = $1 AND movement_type = 'opening_stock' ORDER BY id DESC LIMIT 1",
        [legacy.body.id],
      );
      expect("14_ledger_0_to_current", moves.rows[0]?.quantity_before === 0 && moves.rows[0]?.quantity_after === 7);
      const audit = await client.query(
        "SELECT * FROM audit_logs WHERE action = 'opening_stock_backfilled' AND entity_id = $1",
        [legacy.body.id],
      );
      expect("15_backfill_audit", audit.rows.length >= 1);
    });
    const mgrBackfill = await api(`/opening-stock/backfill/${legacy.body.id}`, mgrSession.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "Manager blocked backfill" }),
    });
    expect("16_manager_backfill_blocked", mgrBackfill.status === 403);

    // --- PRODUCT ADJUSTMENT (17-26) ---
    const pAdj = await createProductWithStock(owner.cookie, {
      name: e2eName("Adjust Ring"),
      category: "rings",
      weight: "0.12",
      purity: "22K",
      quantity: 10,
      barcode: e2eBarcode("OS-ADJ"),
      metal_type: "gold",
    });
    track(tracker, "products", pAdj.body?.id);

    const adjDown = await api("/stock-adjustments", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        productId: pAdj.body.id,
        physicalCount: 8,
        reason: "Physical count lower",
      }),
    });
    expect("17_adjust_lower", adjDown.status === 201 && adjDown.body?.adjustment_delta === -2);
    const adjUp = await api("/stock-adjustments", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        productId: pAdj.body.id,
        physicalCount: 12,
        reason: "Physical count higher",
      }),
    });
    expect("18_adjust_higher", adjUp.status === 201 && adjUp.body?.adjustment_delta === 4);
    expect("19_delta_calculated", adjUp.body?.system_quantity === 8 && adjUp.body?.quantity_after === 12);

    await withDbClient(async (client) => {
      const moves = await client.query(
        "SELECT * FROM stock_movements WHERE product_id = $1 AND movement_type = 'manual_adjustment' ORDER BY id",
        [pAdj.body.id],
      );
      expect("20_adjust_ledger", moves.rows.length === 2 && moves.rows.every(integrityQty));
      const audit = await client.query(
        "SELECT * FROM audit_logs WHERE action = 'stock_adjusted' AND entity_id = $1",
        [pAdj.body.id],
      );
      expect("21_adjust_audit", audit.rows.length >= 2);
    });

    const negCount = await api("/stock-adjustments", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ productId: pAdj.body.id, physicalCount: -1, reason: "Invalid negative" }),
    });
    expect("22_negative_rejected", negCount.status === 400);

    const noOp = await api("/stock-adjustments", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ productId: pAdj.body.id, physicalCount: 12, reason: "No change attempt" }),
    });
    expect("23_noop_rejected", noOp.status === 400);

    expect("24_worker_adjust_blocked", (await api("/stock-adjustments", wrkSession.cookie, {
      method: "POST",
      body: JSON.stringify({ productId: pAdj.body.id, physicalCount: 11, reason: "Worker blocked" }),
    })).status === 403);
    expect("24_customer_adjust_blocked", (await api("/stock-adjustments", custSession.cookie, {
      method: "POST",
      body: JSON.stringify({ productId: pAdj.body.id, physicalCount: 11, reason: "Customer blocked" }),
    })).status === 403);

    const adjIdem = `e2e-adj-${Date.now()}`;
    const [adjA, adjB] = await Promise.all([
      api("/stock-adjustments", owner.cookie, {
        method: "POST",
        body: JSON.stringify({
          productId: pAdj.body.id,
          physicalCount: 11,
          reason: "Concurrent safe",
          idempotencyKey: adjIdem,
        }),
      }),
      api("/stock-adjustments", owner.cookie, {
        method: "POST",
        body: JSON.stringify({
          productId: pAdj.body.id,
          physicalCount: 11,
          reason: "Concurrent safe",
          idempotencyKey: adjIdem,
        }),
      }),
    ]);
    expect("25_concurrent_safe", (adjA.status === 201 || adjA.status === 200) && (adjB.status === 201 || adjB.status === 200));
    const afterConc = await api(`/products/${pAdj.body.id}`, owner.cookie);
    expect("25_final_qty_11", afterConc.body?.quantity === 11);

    const patchAdj = await api(`/stock-adjustments/${adjUp.body?.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ physicalCount: 99 }),
    });
    const delAdj = await api(`/stock-adjustments/${adjUp.body?.id}`, owner.cookie, { method: "DELETE" });
    expect("26_no_edit_delete", patchAdj.status === 404 && delAdj.status === 404);

    // --- PRODUCT CREATION (27-30) ---
    const rejectQty = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Reject Qty"),
        category: "rings",
        weight: "0.10",
        purity: "22K",
        quantity: 3,
        barcode: e2eBarcode("OS-REJ"),
        metal_type: "gold",
      }),
    });
    expect("27_qty_gt_zero_rejected", rejectQty.status === 400 && String(rejectQty.body?.error ?? "").includes("Opening Stock"));

    const zeroProd = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Zero Qty"),
        category: "rings",
        weight: "0.10",
        purity: "22K",
        barcode: e2eBarcode("OS-ZERO"),
        metal_type: "gold",
      }),
    });
    track(tracker, "products", zeroProd.body?.id);
    expect("28_defaults_to_zero", zeroProd.status === 201 && zeroProd.body?.quantity === 0);
    expect("29_barcode_generated", /^[A-Z0-9-]+$/.test(zeroProd.body?.barcode ?? ""));

    const editProd = await api(`/products/${zeroProd.body.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ name: e2eName("Zero Qty Edited") }),
    });
    expect("30_product_edit_works", editProd.status === 200);

    // --- MATERIAL OPENING (31-37) ---
    const purchasesBefore = await api("/purchases", owner.cookie);
    const purchaseCountBefore = Array.isArray(purchasesBefore.body) ? purchasesBefore.body.length : 0;

    const matOpen = await api("/material-opening", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        materialName: e2eName("Opening Scrap"),
        metalType: "gold",
        purity: "22K",
        openingWeight: 12.345,
        reason: "Pre-system material inventory",
      }),
    });
    expect("31_material_opening_created", matOpen.status === 201);
    const matLotId2 = matOpen.body?.material_lot_id ?? matOpen.body?.lot?.id;
    track(tracker, "materialLots", matLotId2);

    const purchasesAfter = await api("/purchases", owner.cookie);
    expect("32_no_purchase_row", (Array.isArray(purchasesAfter.body) ? purchasesAfter.body.length : 0) === purchaseCountBefore);

    const lotDetail = await api(`/material-stock/${matLotId2}`, owner.cookie);
    expect("33_lot_origin_opening", lotDetail.body?.lot_origin === "opening");
    expect("33_no_purchase_ref", lotDetail.body?.purchase_id == null);

    await withDbClient(async (client) => {
      const moves = await client.query(
        "SELECT * FROM material_lot_movements WHERE material_lot_id = $1 AND movement_type = 'material_opening_stock'",
        [matLotId2],
      );
      expect("34_material_opening_ledger", moves.rows.length === 1 && integrityWeight(moves.rows[0]));
      const audit = await client.query(
        "SELECT * FROM audit_logs WHERE action = 'material_opening_created' AND entity_id = $1",
        [matLotId2],
      );
      expect("35_material_opening_audit", audit.rows.length >= 1);
    });

    const stockList = await api("/material-stock", owner.cookie);
    expect("36_in_material_stock", Array.isArray(stockList.body) && stockList.body.some((l) => l.id === matLotId2));

    const refineOpen = await api("/material-refinements", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        materialLotId: matLotId2,
        inputWeight: 5,
        outputWeight: 4.9,
        outputPurity: "22K",
      }),
    });
    expect("37_opening_can_refine", refineOpen.status === 201);

    // --- MATERIAL ADJUSTMENT (38-44) ---
    const matOpen2 = await api("/material-opening", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        materialName: e2eName("Adjust Material"),
        metalType: "gold",
        purity: "22K",
        openingWeight: 10,
        reason: "Material for adjustment tests",
      }),
    });
    const adjMatLot = matOpen2.body?.material_lot_id ?? matOpen2.body?.lot?.id;
    track(tracker, "materialLots", adjMatLot);

    const madDown = await api("/material-adjustments", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ materialLotId: adjMatLot, physicalWeight: 9.5, reason: "Weigh lower" }),
    });
    expect("38_material_adjust_lower", madDown.status === 201);

    const madUp = await api("/material-adjustments", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ materialLotId: adjMatLot, physicalWeight: 10.123, reason: "Weigh higher" }),
    });
    expect("39_material_adjust_higher", madUp.status === 201);
    expect("40_three_dp_precision", parseFloat(madUp.body?.remaining_after ?? madUp.body?.physical_weight) === 10.123);

    await withDbClient(async (client) => {
      const moves = await client.query(
        "SELECT * FROM material_lot_movements WHERE material_lot_id = $1 AND movement_type = 'material_adjustment' ORDER BY id",
        [adjMatLot],
      );
      expect("41_material_ledger", moves.rows.length === 2 && moves.rows.every(integrityWeight));
      const audit = await client.query(
        "SELECT * FROM audit_logs WHERE action = 'material_adjusted' AND entity_id = $1",
        [adjMatLot],
      );
      expect("42_material_adjust_audit", audit.rows.length >= 2);
    });

    await withDbClient(async (client) => {
      await client.query("UPDATE material_stock_lots SET status = 'consumed', remaining_net_weight = '0' WHERE id = $1", [adjMatLot]);
    });
    const consumedAdj = await api("/material-adjustments", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ materialLotId: adjMatLot, physicalWeight: 1, reason: "Blocked consumed" }),
    });
    expect("43_consumed_lot_blocked", consumedAdj.status === 400);

    const matOpen3 = await api("/material-opening", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        materialName: e2eName("Concurrent Mat"),
        metalType: "gold",
        purity: "22K",
        openingWeight: 5,
        reason: "Concurrent material adjust",
      }),
    });
    const concLot = matOpen3.body?.material_lot_id ?? matOpen3.body?.lot?.id;
    track(tracker, "materialLots", concLot);
    const matIdem = `e2e-mad-${Date.now()}`;
    const [ma, mb] = await Promise.all([
      api("/material-adjustments", owner.cookie, {
        method: "POST",
        body: JSON.stringify({ materialLotId: concLot, physicalWeight: 4.5, reason: "Concurrent", idempotencyKey: matIdem }),
      }),
      api("/material-adjustments", owner.cookie, {
        method: "POST",
        body: JSON.stringify({ materialLotId: concLot, physicalWeight: 4.5, reason: "Concurrent", idempotencyKey: matIdem }),
      }),
    ]);
    expect("44_material_concurrent_safe", (ma.status === 201 || ma.status === 200) && (mb.status === 201 || mb.status === 200));

    // --- REGRESSION SMOKE (45-54) ---
    const saleProd = await createProductWithStock(owner.cookie, {
      name: e2eName("Sale Smoke"),
      category: "rings",
      weight: "0.12",
      purity: "22K",
      quantity: 3,
      barcode: e2eBarcode("OS-SALE"),
      metal_type: "gold",
    });
    track(tracker, "products", saleProd.body?.id);
    const metalValue = rate * 0.12;
    const making = metalValue * 0.2;
    const taxable = metalValue + making;
    const gst = taxable * 0.03;
    const lineTotal = Math.round((taxable + gst) * 100) / 100;
    const sale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: custRec.body.id,
        saleDate: today,
        totalAmount: lineTotal,
        advancePaid: lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: Math.round(gst * 100) / 100,
        items: [{
          productId: saleProd.body.id,
          pcs: 1,
          netWeight: "0.12",
          grossWeight: "0.12",
          purity: "22K",
          metalType: "gold",
          makingChargeType: "percentage",
          makingChargeValue: "20",
          metalValue,
          makingChargeAmount: making,
          taxableValue: taxable,
          gstAmount: gst,
          lineTotal,
        }],
      }),
    });
    track(tracker, "sales", sale.body?.id);
    expect("45_sales_work", sale.status === 201);

    const voidRes = await api(`/sales/${sale.body.id}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "E2E void smoke test" }),
    });
    expect("46_sale_void_works", voidRes.status === 200);

    const purLine = {
      intakeType: "material",
      metalType: "gold",
      purity: "22K",
      pcs: 1,
      netWeight: "0.10",
      grossWeight: "0.11",
      metalRate: "65000",
      metalValue: 6500,
      makingChargeType: "fixed",
      makingChargeValue: "0",
      makingChargeAmount: 0,
      gstAmount: 0,
      lineTotal: 6500,
      description: e2eName("Purchase Smoke"),
      item_type_key: "jhumka",
    };
    const purchase = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: today,
        supplierName: e2eName("Smoke Seller"),
        totalAmount: purLine.lineTotal,
        gstAmount: 0,
        amountPaid: purLine.lineTotal,
        items: [purLine],
      }),
    });
    track(tracker, "purchases", purchase.body?.id);
    expect("47_purchases_work", purchase.status === 201);

    const exProd = await createProductWithStock(owner.cookie, {
      name: e2eName("Exchange Smoke"),
      category: "rings",
      weight: "0.10",
      purity: "22K",
      quantity: 2,
      barcode: e2eBarcode("OS-EX"),
      metal_type: "gold",
    });
    track(tracker, "products", exProd.body?.id);
    const exMetalValue = rate * 0.1;
    const exMaking = exMetalValue * 0.2;
    const exTaxable = exMetalValue + exMaking;
    const exGst = exTaxable * 0.03;
    const exLineTotal = Math.round((exTaxable + exGst) * 100) / 100;
    const exSale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: custRec.body.id,
        saleDate: today,
        totalAmount: exLineTotal,
        advancePaid: exLineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: Math.round(exGst * 100) / 100,
        items: [{
          productId: exProd.body.id,
          pcs: 1,
          netWeight: "0.10",
          grossWeight: "0.10",
          purity: "22K",
          metalType: "gold",
          makingChargeType: "percentage",
          makingChargeValue: "20",
          metalValue: exMetalValue,
          makingChargeAmount: exMaking,
          taxableValue: exTaxable,
          gstAmount: exGst,
          lineTotal: exLineTotal,
        }],
      }),
    });
    track(tracker, "sales", exSale.body?.id);
    const exElig = await api(`/sales/${exSale.body.id}/exchange-eligibility`, owner.cookie);
    const exReturnedItem = exElig.body?.items?.[0];
    const exOrigValue = exReturnedItem?.suggestedExchangeValue ?? exLineTotal;
    const exchange = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: exSale.body.id,
        exchangeDate: today,
        returnedItems: [{
          originalSaleItemId: exReturnedItem?.id ?? null,
          productId: exReturnedItem?.productId,
          metalType: "gold",
          quantity: parseInt(String(exReturnedItem?.pcs ?? 1), 10) || 1,
          weight: String(exReturnedItem?.netWeight ?? "0.10"),
          exchangeValue: exOrigValue,
          eligibilityConfirmed: true,
        }],
        replacementItems: [{
          productId: exProd.body.id,
          metalType: "gold",
          quantity: 1,
          weight: "0.10",
          purity: "22K",
          description: exProd.body.name,
          metalRate: String(rate),
          metalValue: String(exMetalValue),
          makingChargeType: "percentage",
          makingChargeValue: "20",
          makingChargeAmount: String(exMaking),
          taxableValue: String(exTaxable),
          gstAmount: String(exGst),
          lineTotal: String(exLineTotal),
        }],
      }),
    });
    expect("48_exchanges_work", exchange.status === 201);
    if (exchange.body?.id) track(tracker, "exchanges", exchange.body.id);

    expect("49_refinement_works", refineOpen.status === 201);

    const mfpLot = await api("/material-opening", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        materialName: e2eName("MFP Smoke Lot"),
        metalType: "gold",
        purity: "22K",
        openingWeight: 2,
        reason: "Material for finished product smoke",
      }),
    });
    const mfpLotId = mfpLot.body?.material_lot_id ?? mfpLot.body?.lot?.id;
    track(tracker, "materialLots", mfpLotId);
    const mfp = await api("/material-finished-products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        materialLotId: mfpLotId,
        name: e2eName("MFP Smoke"),
        category: "earrings",
        metal_type: "gold",
        purity: "22K",
        weight: 1.5,
        quantity: 1,
      }),
    });
    if (mfp.body?.id) track(tracker, "products", mfp.body.id);
    expect("50_material_finished_product_works", mfp.status === 201);

    await withDbClient(async (client) => {
      const sm = await client.query("SELECT COUNT(*)::int AS c FROM stock_movements WHERE product_id = $1", [pOpen.body.id]);
      expect("51_stock_ledger_exists", sm.rows[0]?.c >= 1);
    });

    const paySale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: custRec.body.id,
        saleDate: today,
        totalAmount: lineTotal,
        advancePaid: lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: Math.round(gst * 100) / 100,
        items: [{
          productId: saleProd.body.id,
          pcs: 1,
          netWeight: "0.12",
          grossWeight: "0.12",
          purity: "22K",
          metalType: "gold",
          makingChargeType: "percentage",
          makingChargeValue: "20",
          metalValue,
          makingChargeAmount: making,
          taxableValue: taxable,
          gstAmount: gst,
          lineTotal,
        }],
      }),
    });
    track(tracker, "sales", paySale.body?.id);
    expect("52_payment_safety", paySale.status === 201 && paySale.body?.payment_status !== "underpaid");

    const invReport = await api("/reports/product-stock", owner.cookie);
    expect("53_i5_reports", invReport.status === 200);

    const i18nKeys = await api("/jewellery-item-types", owner.cookie);
    expect("54_i18n_items", i18nKeys.status === 200 && Array.isArray(i18nKeys.body) && i18nKeys.body.some((i) => i.gu && i.hi));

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
