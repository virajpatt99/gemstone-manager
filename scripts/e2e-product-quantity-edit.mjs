/**
 * E2E: Simple product quantity workflow via Edit Product.
 * Run: node scripts/e2e-product-quantity-edit.mjs
 */
import {
  api,
  cleanupTracked,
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

async function lastMovement(client, productId) {
  const { rows } = await client.query(
    `SELECT movement_type, quantity_delta, quantity_before, quantity_after, reason
     FROM stock_movements WHERE product_id = $1 ORDER BY id DESC LIMIT 1`,
    [productId],
  );
  return rows[0] ?? null;
}

async function createRoleUser(ownerCookie, role, label) {
  const mobile = e2eMobile(role === "worker" ? "6" : "5");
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

  const wrk = await createRoleUser(owner.cookie, "worker", "Qty Worker");
  track(tracker, "users", wrk.res.body?.id);
  const wrkSession = await login(wrk.mobile, "1234");

  const custRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Qty Customer"), mobile: e2eMobile("7") }),
  });
  track(tracker, "customers", custRec.body?.id);

  try {
    const created = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Qty Edit Ring"),
        category: "rings",
        weight: "0.12",
        purity: "22K",
        barcode: e2eBarcode("QTY-EDIT"),
        metal_type: "gold",
      }),
    });
    track(tracker, "products", created.body?.id);
    const productId = created.body?.id;
    expect("01_product_created", created.status === 201 && created.body?.quantity === 0);

    const rejectNeg = await api(`/products/${productId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: -1, expectedQuantity: 0 }),
    });
    expect("02_reject_negative", rejectNeg.status === 400);

    const rejectDec = await api(`/products/${productId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: 2.5, expectedQuantity: 0 }),
    });
    expect("03_reject_decimal", rejectDec.status === 400);

    const workerPatch = await api(`/products/${productId}`, wrkSession.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: 4, expectedQuantity: 0 }),
    });
    expect("04_worker_forbidden", workerPatch.status === 403);

    const setQty = await api(`/products/${productId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: 4, expectedQuantity: 0 }),
    });
    expect("05_set_qty_4", setQty.status === 200 && setQty.body?.quantity === 4);

    await withDbClient(async (client) => {
      const mov = await lastMovement(client, productId);
      expect(
        "06_movement_plus_4",
        mov?.movement_type === "manual_adjustment"
          && mov.quantity_delta === 4
          && mov.quantity_before === 0
          && mov.quantity_after === 4,
        JSON.stringify(mov),
      );
    });

    const metalValue = rate * 0.12;
    const making = metalValue * 0.2;
    const taxable = metalValue + making;
    const gst = taxable * 0.03;
    const lineTotal = Math.round((taxable + gst) * 100) / 100;

    const saleOne = await api("/sales", owner.cookie, {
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
          productId,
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
    track(tracker, "sales", saleOne.body?.id);
    expect("07_sale_one", saleOne.status === 201);

    const afterSale = await api(`/products/${productId}`, owner.cookie);
    expect("08_qty_after_sale", afterSale.body?.quantity === 3);

    const oversell = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: custRec.body.id,
        saleDate: today,
        totalAmount: lineTotal * 5,
        advancePaid: lineTotal * 5,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: Math.round(gst * 500) / 100,
        items: [{
          productId,
          pcs: 5,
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
    expect("09_oversell_rejected", oversell.status === 400);

    const bumpQty = await api(`/products/${productId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({
        name: e2eName("Qty Edit Ring Updated"),
        quantity: 10,
        expectedQuantity: 3,
      }),
    });
    expect("10_bump_to_10", bumpQty.status === 200 && bumpQty.body?.quantity === 10);

    await withDbClient(async (client) => {
      const mov = await lastMovement(client, productId);
      expect(
        "11_movement_plus_7",
        mov?.quantity_delta === 7 && mov.quantity_before === 3 && mov.quantity_after === 10,
        JSON.stringify(mov),
      );
    });

    const reduceQty = await api(`/products/${productId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: 7, expectedQuantity: 10 }),
    });
    expect("12_reduce_to_7", reduceQty.status === 200 && reduceQty.body?.quantity === 7);

    await withDbClient(async (client) => {
      const mov = await lastMovement(client, productId);
      expect(
        "13_movement_minus_3",
        mov?.quantity_delta === -3 && mov.quantity_before === 10 && mov.quantity_after === 7,
        JSON.stringify(mov),
      );
    });

    const stale = await api(`/products/${productId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: 5, expectedQuantity: 10 }),
    });
    expect("14_stale_expected", stale.status === 409);

    const zeroOk = await api(`/products/${productId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: 0, expectedQuantity: 7 }),
    });
    expect("15_zero_allowed", zeroOk.status === 200 && zeroOk.body?.quantity === 0);

    await withDbClient(async (client) => {
      await client.query(
        "UPDATE products SET origin_type = 'material_lot' WHERE id = $1",
        [productId],
      );
    });
    const materialBlock = await api(`/products/${productId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: 1, expectedQuantity: 0 }),
    });
    expect("16_material_origin_blocked", materialBlock.status === 400);
    expect(
      "17_material_origin_message",
      String(materialBlock.body?.error ?? "").toLowerCase().includes("material"),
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
