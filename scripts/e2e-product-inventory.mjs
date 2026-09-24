import { E2E_PREFIX, api, cleanupTracked, createTracker, e2eBarcode, e2eMobile, e2eName, loginOwner, track, createProductWithStock } from "./e2e-helpers.mjs";

const tracker = createTracker();
let exitCode = 0;

try {
  const owner = await loginOwner();
  console.log("LOGIN: OK");

  const cust = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Inventory Customer"),
      mobile: e2eMobile("7"),
      city: "E2E",
    }),
  });
  track(tracker, "customers", cust.body?.id);
  if (cust.status !== 201) {
    console.log("E2E_PRODUCT_INVENTORY: FAIL (customer create)", cust.status);
    exitCode = 1;
  } else {
    const customerId = cust.body.id;

    const p1 = await createProductWithStock(owner.cookie, {
        name: e2eName("Inv Ring A"),
        category: "rings",
        weight: 0.15,
        purity: "22K",
        quantity: 2,
        metal_type: "gold",
        gross_weight: 0.16,
        making_charge: 20,
        making_charge_type: "percentage",
        barcode: e2eBarcode("A"),
    });
    track(tracker, "products", p1.body?.id);

    const p2 = await createProductWithStock(owner.cookie, {
        name: e2eName("Inv Ring B"),
        category: "rings",
        weight: 0.2,
        purity: "22K",
        quantity: 1,
        metal_type: "gold",
        gross_weight: 0.21,
        making_charge: 15,
        making_charge_type: "percentage",
        barcode: e2eBarcode("B"),
    });
    track(tracker, "products", p2.body?.id);

    console.log("CREATE_P1:", p1.status, p1.body?.barcode);
    console.log("CREATE_P2:", p2.status, p2.body?.barcode);

    if (p1.status !== 201 || p2.status !== 201) {
      console.log("E2E_PRODUCT_INVENTORY: FAIL (product create)");
      exitCode = 1;
    } else {
      const dup = await createProductWithStock(owner.cookie, {
          name: e2eName("Dup"),
          category: "rings",
          weight: 0.1,
          purity: "22K",
          quantity: 1,
          barcode: e2eBarcode("A"),
      });
      console.log("DUPLICATE_BARCODE:", dup.status, dup.body?.error ?? "unexpected");

      // Create endpoint inserts before barcode check; 409 can leave an orphan row.
      const dupSearch = await api(
        `/products?search=${encodeURIComponent(e2eName("Dup"))}`,
        owner.cookie,
      );
      for (const row of dupSearch.body ?? []) {
        if (row.name === e2eName("Dup")) track(tracker, "products", row.id);
      }

      const lookupA = await api(`/products/barcode/${encodeURIComponent(e2eBarcode("A"))}`, owner.cookie);
      const lookupB = await api(`/products/barcode/${encodeURIComponent(e2eBarcode("B"))}`, owner.cookie);
      console.log("LOOKUP_A:", lookupA.status, lookupA.body?.name);
      console.log("LOOKUP_B:", lookupB.status, lookupB.body?.name);

      const rate = 125000;
      const item1 = {
        productId: p1.body.id,
        pcs: 1,
        netWeight: "0.15",
        grossWeight: "0.16",
        purity: "22K",
        metalType: "gold",
        metalValue: 18750,
        makingChargeType: "percentage",
        makingChargeValue: "20",
        makingChargeAmount: 3750,
        taxableValue: 22500,
        gstAmount: 675,
        lineTotal: 23175,
        description: p1.body.name,
      };
      const item2 = {
        productId: p2.body.id,
        pcs: 1,
        netWeight: "0.2",
        grossWeight: "0.21",
        purity: "22K",
        metalType: "gold",
        metalValue: 25000,
        makingChargeType: "percentage",
        makingChargeValue: "15",
        makingChargeAmount: 3750,
        taxableValue: 28750,
        gstAmount: 862.5,
        lineTotal: 29612.5,
        description: p2.body.name,
      };
      const total = item1.lineTotal + item2.lineTotal;

      const oversell = await api("/sales", owner.cookie, {
        method: "POST",
        body: JSON.stringify({
          customerId,
          saleDate: new Date().toISOString().split("T")[0],
          totalAmount: total * 2,
          advancePaid: total,
          paymentMethod: "cash",
          metalRate: rate,
          gstAmount: item1.gstAmount + item2.gstAmount,
          items: [{ ...item1, pcs: 99 }, item2],
        }),
      });
      console.log("OVERSELL_BLOCK:", oversell.status, oversell.body?.error ?? "unexpected");

      const sale = await api("/sales", owner.cookie, {
        method: "POST",
        body: JSON.stringify({
          customerId,
          saleDate: new Date().toISOString().split("T")[0],
          totalAmount: total,
          advancePaid: total,
          paymentMethod: "cash",
          metalRate: rate,
          gstAmount: item1.gstAmount + item2.gstAmount,
          soldBy: 1,
          notes: e2eName("inventory sale"),
          items: [item1, item2],
        }),
      });
      track(tracker, "sales", sale.body?.id);
      console.log("SALE:", sale.status, sale.body?.id);
      console.log("SALE_ITEMS:", sale.body?.items?.length);

      const afterP1 = await api(`/products/${p1.body.id}`, owner.cookie);
      const afterP2 = await api(`/products/${p2.body.id}`, owner.cookie);
      console.log("P1_QTY_AFTER:", afterP1.body?.quantity, "status:", afterP1.body?.status);
      console.log("P2_QTY_AFTER:", afterP2.body?.quantity, "status:", afterP2.body?.status);

      const history = await api(`/products/${p1.body.id}/sales`, owner.cookie);
      console.log("P1_SALES_HISTORY:", history.body?.length ?? 0);

      const pass =
        dup.status === 409 &&
        lookupA.body?.id === p1.body.id &&
        lookupB.body?.id === p2.body.id &&
        oversell.status === 400 &&
        sale.status === 201 &&
        afterP1.body?.quantity === 1 &&
        afterP2.body?.quantity === 0 &&
        afterP2.body?.status === "sold" &&
        (history.body?.length ?? 0) >= 1;

      console.log("E2E_PRODUCT_INVENTORY:", pass ? "PASS" : "FAIL");
      if (!pass) exitCode = 1;
    }
  }
} catch (err) {
  console.error("E2E_PRODUCT_INVENTORY_ERROR:", err.message);
  exitCode = 1;
} finally {
  try {
    const owner = await loginOwner();
    const warnings = await cleanupTracked(tracker, owner.cookie);
    console.log(`E2E_CLEANUP (${E2E_PREFIX}):`, warnings.length ? "warnings" : "ok");
  } catch (cleanupErr) {
    console.error("E2E_CLEANUP_FAILED:", cleanupErr.message);
    if (exitCode === 0) exitCode = 1;
  }
}

process.exit(exitCode);
