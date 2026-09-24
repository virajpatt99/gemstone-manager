/**
 * E2E: I4 inventory bypass protection.
 * Run: node scripts/e2e-inventory-bypass.mjs
 */
import {
  api,
  addOpeningStock,
  cleanupTracked,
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

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  try {
    const rejectCreate = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Bypass Reject"),
        category: "rings",
        weight: "0.12",
        purity: "22K",
        quantity: 4,
        barcode: e2eBarcode("BYP-REJ"),
        metal_type: "gold",
      }),
    });
    expect("post_quantity_rejected", rejectCreate.status === 400);
    expect("post_quantity_error", String(rejectCreate.body?.error ?? "").includes("Opening Stock"));

    const product = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Bypass Product"),
        category: "rings",
        weight: "0.12",
        purity: "22K",
        quantity: 0,
        barcode: e2eBarcode("BYP"),
        metal_type: "gold",
      }),
    });
    track(tracker, "products", product.body?.id);
    expect("product_created", product.status === 201 && product.body?.quantity === 0);

    const opening = await addOpeningStock(owner.cookie, product.body.id, 4, "E2E bypass opening stock");
    expect("opening_stock_added", opening.status === 201);

    const patchQty = await api(`/products/${product.body.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: 99 }),
    });
    expect("patch_quantity_rejected", patchQty.status === 400);
    expect("patch_quantity_error_message", (patchQty.body?.error ?? "").includes("Stock quantity"));

    const afterReject = await api(`/products/${product.body.id}`, owner.cookie);
    expect("quantity_unchanged_after_reject", afterReject.body?.quantity === 4);

    const patchName = await api(`/products/${product.body.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ name: e2eName("Bypass Renamed") }),
    });
    expect("patch_name_still_works", patchName.status === 200);

    const cust = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Bypass Customer"), mobile: e2eMobile("4") }),
    });
    track(tracker, "customers", cust.body?.id);

    const metalValue = rate * 0.12;
    const making = metalValue * 0.2;
    const taxable = metalValue + making;
    const gst = taxable * 0.03;
    const lineTotal = Math.round((taxable + gst) * 100) / 100;
    const sale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: cust.body.id,
        saleDate: today,
        totalAmount: lineTotal,
        advancePaid: lineTotal,
        paymentMethod: "cash",
        metalRate: rate,
        gstAmount: Math.round(gst * 100) / 100,
        items: [{
          productId: product.body.id,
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
    expect("controlled_sale_ok", sale.status === 201);

    await withDbClient(async (client) => {
      const moves = await client.query(
        "SELECT * FROM stock_movements WHERE entity_type = 'sale' AND entity_id = $1",
        [sale.body.id],
      );
      expect("sale_has_ledger_row", moves.rows.length === 1 && moves.rows[0].quantity_delta === -1);
      expect("ledger_integrity", moves.rows[0].quantity_before + moves.rows[0].quantity_delta === moves.rows[0].quantity_after);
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
