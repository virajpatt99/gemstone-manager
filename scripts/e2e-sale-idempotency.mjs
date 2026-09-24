/**
 * E2E: Sale idempotency — duplicate POST returns same sale, stock deducted once.
 * Run: node scripts/e2e-sale-idempotency.mjs
 */
import {
  api,
  cleanupTracked,
  createProductWithStock,
  createTracker,
  e2eBarcode,
  e2eIdempotencyKey,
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

function buildSaleBody(customerId, productId, idempotencyKey) {
  const net = 0.12;
  const metalValue = round(rate * net);
  const making = round(metalValue * 0.2);
  const taxable = round(metalValue + making);
  const gst = round(taxable * 0.03);
  const lineTotal = round(taxable + gst);
  return {
    idempotencyKey,
    customerId,
    saleDate: today,
    totalAmount: lineTotal,
    advancePaid: lineTotal,
    paymentMethod: "cash",
    metalRate: rate,
    gstAmount: gst,
    items: [{
      productId,
      pcs: 1,
      netWeight: String(net),
      grossWeight: String(net),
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
      body: JSON.stringify({ name: e2eName("Idem Customer"), mobile: e2eMobile("3") }),
    });
    track(tracker, "customers", cust.body?.id);

    const product = await createProductWithStock(owner.cookie, {
      name: e2eName("Idem Ring"),
      category: "rings",
      weight: "0.12",
      purity: "22K",
      quantity: 5,
      barcode: e2eBarcode("IDEM-RING"),
      metal_type: "gold",
    });
    track(tracker, "products", product.body?.id);
    const productId = product.body?.id;
    const qtyBefore = product.body?.quantity ?? 5;

    const idemKey = e2eIdempotencyKey("sale-repeat");
    const body = buildSaleBody(cust.body.id, productId, idemKey);

    const first = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify(body),
    });
    track(tracker, "sales", first.body?.id);
    expect("01_first_creates", first.status === 201 && first.body?.id != null, `status=${first.status}`);

    const second = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify(body),
    });
    expect("02_repeat_same_id", second.status === 200 && second.body?.id === first.body?.id, `status=${second.status} id=${second.body?.id}`);
    expect("03_repeat_same_total", parseFloat(second.body?.totalAmount) === parseFloat(first.body?.totalAmount));

    const otherKey = e2eIdempotencyKey("sale-other");
    const third = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ ...body, idempotencyKey: otherKey }),
    });
    track(tracker, "sales", third.body?.id);
    expect("04_different_key_new_sale", third.status === 201 && third.body?.id !== first.body?.id);

    await withDbClient(async (client) => {
      const { rows } = await client.query(
        "SELECT COUNT(*)::int AS cnt FROM sales WHERE idempotency_key = $1",
        [idemKey],
      );
      expect("05_one_row_per_key", rows[0]?.cnt === 1, `cnt=${rows[0]?.cnt}`);

      const mov = await client.query(
        "SELECT COALESCE(SUM(quantity_delta), 0)::int AS delta FROM stock_movements WHERE entity_type = 'sale' AND entity_id = ANY($1::int[])",
        [[first.body.id, third.body.id]],
      );
      expect("06_stock_deducted_twice_total", mov.rows[0]?.delta === -2, `delta=${mov.rows[0]?.delta}`);
    });

    const after = await api(`/products/${productId}`, owner.cookie);
    expect("07_qty_after_two_sales", after.body?.quantity === qtyBefore - 2, `before=${qtyBefore} after=${after.body?.quantity}`);

    const noKey = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ ...body, idempotencyKey: "" }),
    });
    expect("08_missing_key_rejected", noKey.status === 400);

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
