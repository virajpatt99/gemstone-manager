import { E2E_PREFIX, api, cleanupTracked, createTracker, e2eBarcode, e2eMobile, e2eName, loginOwner, track, createProductWithStock } from "./e2e-helpers.mjs";

const tracker = createTracker();
let exitCode = 0;
let passed = 0;
let failed = 0;

function check(name, cond, detail = "") {
  if (cond) {
    passed += 1;
    console.log(`PASS: ${name}`, detail);
  } else {
    failed += 1;
    console.log(`FAIL: ${name}`, detail);
    exitCode = 1;
  }
}

function trackPurchaseProducts(tracker, purchaseBody) {
  track(tracker, "purchases", purchaseBody?.id);
  for (const item of purchaseBody?.items ?? []) {
    track(tracker, "products", item.product_id ?? item.productId);
  }
}

function lineItem(intakeType, overrides = {}) {
  const defaultRate = 65000;
  const net = overrides.net ?? 0.12;
  const pcs = overrides.pcs ?? 1;
  const rate = overrides.rate ?? defaultRate;
  const metalValue = rate * net * pcs;
  const making = overrides.making ?? 0;
  const taxable = metalValue + making;
  const gstRate = overrides.gstRate ?? 0;
  const gst = taxable * gstRate;
  const lineTotal = taxable + gst;
  return {
    intakeType,
    metalType: overrides.metal ?? "gold",
    purity: overrides.purity ?? "22K",
    pcs,
    netWeight: String(net),
    grossWeight: String(net + 0.01),
    metalRate: String(rate),
    metalValue,
    makingChargeType: "fixed",
    makingChargeValue: "0",
    makingChargeAmount: making,
    gstAmount: gst,
    lineTotal,
    description: overrides.description,
    item_type_key: overrides.itemTypeKey,
    productId: overrides.productId,
    newProduct: overrides.newProduct,
    ...overrides.extra,
  };
}

try {
  const owner = await loginOwner();
  check("LOGIN", owner.status === 200);

  async function countE2eProducts() {
    const res = await api(`/products?search=${encodeURIComponent(E2E_PREFIX)}`, owner.cookie);
    return Array.isArray(res.body) ? res.body.length : 0;
  }

  const countBefore = await countE2eProducts();

  const base = await createProductWithStock(owner.cookie, {
      name: e2eName("Restock Base"),
      category: "rings",
      weight: 0.1,
      purity: "22K",
      quantity: 5,
      metal_type: "gold",
      barcode: e2eBarcode("RESTOCK-BASE"),
  });
  track(tracker, "products", base.body?.id);
  check("BASE_PRODUCT", base.status === 201, `qty=${base.body?.quantity}`);

  const goldRate = 65000;
  const silverRate = 850;

  // 1. Old Gold Chain → material
  const goldChainLine = lineItem("material", {
    description: e2eName("Old Gold Chain"),
    net: 10.5,
    rate: goldRate,
  });
  const matPurchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      billNumber: e2eBarcode("MAT-GOLD"),
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Material Seller"),
      supplierMobile: e2eMobile("8"),
      totalAmount: goldChainLine.lineTotal,
      gstAmount: goldChainLine.gstAmount,
      amountPaid: goldChainLine.lineTotal,
      paymentMethod: "cash",
      items: [goldChainLine],
    }),
  });
  trackPurchaseProducts(tracker, matPurchase.body);
  check("MATERIAL_PURCHASE", matPurchase.status === 201);
  const matItem = matPurchase.body?.items?.[0];
  check("MATERIAL_NO_PRODUCT", !matItem?.product_id && !matItem?.productId);
  check("MATERIAL_LOT", !!matItem?.material_lot_id);
  check("MATERIAL_INTAKE", matItem?.intake_type === "material");
  check("MATERIAL_ZERO_GST", parseFloat(matPurchase.body?.gst_amount ?? matPurchase.body?.gstAmount ?? -1) === 0);

  const countAfterMat = await countE2eProducts();
  check("MATERIAL_NO_NEW_PRODUCT", countAfterMat === countBefore + 1, `before=${countBefore} after=${countAfterMat} (+1 base only)`);

  const matSearch = await api(`/products?search=${encodeURIComponent(e2eName("Old Gold Chain"))}`, owner.cookie);
  check("MATERIAL_NOT_IN_SEARCH", !(matSearch.body ?? []).some((p) => p.name?.includes("Old Gold Chain")));

  // 2. Silver Payal → melt
  const silverMeltLine = lineItem("melt", {
    metal: "silver",
    purity: "925",
    description: e2eName("Old Silver Payal"),
    net: 5,
    rate: silverRate,
    itemTypeKey: "payal",
  });
  const meltPurchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Melt Seller"),
      totalAmount: silverMeltLine.lineTotal,
      gstAmount: silverMeltLine.gstAmount,
      amountPaid: 0,
      items: [silverMeltLine],
    }),
  });
  trackPurchaseProducts(tracker, meltPurchase.body);
  check("MELT_PURCHASE", meltPurchase.status === 201);
  check("MELT_LOT", !!meltPurchase.body?.items?.[0]?.material_lot_id);
  check("MELT_NO_PRODUCT", !meltPurchase.body?.items?.[0]?.product_id);
  check("MELT_ZERO_GST", parseFloat(meltPurchase.body?.gst_amount ?? meltPurchase.body?.gstAmount ?? -1) === 0);

  // 3. Finished Gold Earring
  const finGoldLine = lineItem("finished", {
    net: 0.12,
    itemTypeKey: "jhumka",
    newProduct: {
      name: e2eName("Gold Earring Resale"),
      item_type_key: "jhumka",
      category: "earrings",
      purity: "22K",
      weight: 0.12,
      gross_weight: 0.13,
      metal_type: "gold",
    },
  });
  const finGold = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Finished Seller"),
      totalAmount: finGoldLine.lineTotal,
      gstAmount: finGoldLine.gstAmount,
      amountPaid: finGoldLine.lineTotal,
      items: [finGoldLine],
    }),
  });
  trackPurchaseProducts(tracker, finGold.body);
  check("FINISHED_GOLD", finGold.status === 201);
  const finGoldItem = finGold.body?.items?.[0];
  check("FINISHED_GOLD_PRODUCT", !!finGoldItem?.product_id);
  check("FINISHED_GOLD_BARCODE", !!finGoldItem?.product_barcode);
  check("FINISHED_AUTO_BARCODE", String(finGoldItem?.product_barcode ?? "").startsWith("MLJ"));
  check("FINISHED_GOLD_QTY", finGoldItem?.product_id && (await api(`/products/${finGoldItem.product_id}`, owner.cookie)).body?.quantity >= 1);

  // 4. Finished Silver Payal
  const finSilverLine = lineItem("finished", {
    metal: "silver",
    purity: "925",
    net: 0.25,
    rate: silverRate,
    itemTypeKey: "payal",
    newProduct: {
      name: e2eName("Silver Payal Resale"),
      item_type_key: "payal",
      category: "bangles",
      purity: "925",
      weight: 0.25,
      metal_type: "silver",
    },
  });
  const finSilver = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Silver Finished Seller"),
      totalAmount: finSilverLine.lineTotal,
      gstAmount: finSilverLine.gstAmount,
      amountPaid: finSilverLine.lineTotal,
      items: [finSilverLine],
    }),
  });
  trackPurchaseProducts(tracker, finSilver.body);
  check("FINISHED_SILVER", finSilver.status === 201);
  check("FINISHED_SILVER_PURITY", finSilver.body?.items?.[0]?.purity === "925");
  check("FINISHED_SILVER_AUTO_BARCODE", String(finSilver.body?.items?.[0]?.product_barcode ?? "").startsWith("MLJ"));
  check(
    "BARCODE_UNIQUE",
    finGoldItem?.product_barcode &&
      finSilver.body?.items?.[0]?.product_barcode &&
      finGoldItem.product_barcode !== finSilver.body.items[0].product_barcode,
  );

  // Necklace category mapping (finished)
  const necklaceLine = lineItem("finished", {
    net: 0.2,
    itemTypeKey: "haar",
    newProduct: {
      name: e2eName("Necklace Resale"),
      item_type_key: "haar",
      category: "necklaces",
      purity: "22K",
      weight: 0.2,
      metal_type: "gold",
    },
  });
  const necklacePurchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Necklace Seller"),
      totalAmount: necklaceLine.lineTotal,
      gstAmount: necklaceLine.gstAmount,
      amountPaid: necklaceLine.lineTotal,
      items: [necklaceLine],
    }),
  });
  trackPurchaseProducts(tracker, necklacePurchase.body);
  check("CATEGORY_NECKLACE", necklacePurchase.status === 201);
  const necklaceProductId = necklacePurchase.body?.items?.[0]?.product_id ?? necklacePurchase.body?.items?.[0]?.productId;
  const necklaceProduct = necklaceProductId
    ? await api(`/products/${necklaceProductId}`, owner.cookie)
    : { body: null };
  check("CATEGORY_NECKLACE_PRODUCT", necklaceProduct.body?.category === "necklaces");

  // 5. Restock existing
  const countBeforeRestock = await countE2eProducts();
  const restockLine = lineItem("restock", {
    productId: base.body.id,
    net: 0.1,
    pcs: 3,
  });
  const restockPurchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Restock Seller"),
      totalAmount: restockLine.lineTotal,
      gstAmount: restockLine.gstAmount,
      amountPaid: restockLine.lineTotal * 0.5,
      items: [restockLine],
    }),
  });
  trackPurchaseProducts(tracker, restockPurchase.body);
  check("RESTOCK_PURCHASE", restockPurchase.status === 201);
  check("RESTOCK_PARTIAL", restockPurchase.body?.status === "partial");
  const afterBase = await api(`/products/${base.body.id}`, owner.cookie);
  check("RESTOCK_QTY", afterBase.body?.quantity === 8, `got ${afterBase.body?.quantity}`);
  check("RESTOCK_SAME_BARCODE", afterBase.body?.barcode === base.body?.barcode);
  const countAfterRestockProducts = await countE2eProducts();
  check("RESTOCK_NO_NEW_PRODUCT", countBeforeRestock === countAfterRestockProducts);

  // 6. Custom Gujarati material name
  const gujLine = lineItem("material", {
    description: "જૂની ડિઝાઇનની વીંટી",
    net: 0.08,
  });
  const gujPurchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Gujarati Seller"),
      totalAmount: gujLine.lineTotal,
      gstAmount: gujLine.gstAmount,
      amountPaid: gujLine.lineTotal,
      items: [gujLine],
    }),
  });
  trackPurchaseProducts(tracker, gujPurchase.body);
  check("GUJARATI_MATERIAL", gujPurchase.status === 201);
  check("GUJARATI_NAME", gujPurchase.body?.items?.[0]?.description === "જૂની ડિઝાઇનની વીંટી");

  // 7. Document attached (mock url)
  const docLine = lineItem("material", { net: 0.05, description: e2eName("Doc Item") });
  const docPurchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Doc Seller"),
      totalAmount: docLine.lineTotal,
      gstAmount: docLine.gstAmount,
      amountPaid: docLine.lineTotal,
      documentUrl: "/api/uploads/purchases/e2e-test-doc.pdf",
      items: [docLine],
    }),
  });
  trackPurchaseProducts(tracker, docPurchase.body);
  check("DOC_ATTACHED", docPurchase.status === 201 && !!docPurchase.body?.document_url);

  // 8. No document — already tested above

  // 9–10. Partial + full payment on restock purchase
  const pay = await api(`/purchases/${restockPurchase.body?.id}/payments`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      amount: parseFloat(restockPurchase.body.remaining_amount),
      paymentDate: new Date().toISOString().split("T")[0],
    }),
  });
  check("FOLLOWUP_PAYMENT", pay.status === 201);
  const afterPay = await api(`/purchases/${restockPurchase.body?.id}`, owner.cookie);
  check("PAYMENT_COMPLETED", afterPay.body?.status === "completed");

  // 11. Silver + 22K rejected
  const badSilver = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Bad Purity"),
      totalAmount: 1000,
      amountPaid: 0,
      items: [lineItem("material", { metal: "silver", purity: "22K", net: 1, rate: 850 })],
    }),
  });
  check("SILVER_22K_REJECTED", badSilver.status === 400);

  // 14. Rollback on invalid product
  const fail = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Fail Rollback"),
      totalAmount: 1000,
      amountPaid: 1000,
      items: [lineItem("restock", { productId: 999999, net: 0.1 })],
    }),
  });
  check("FAIL_ROLLBACK", fail.status === 400);
  const afterFailBase = await api(`/products/${base.body.id}`, owner.cookie);
  check("QTY_UNCHANGED_AFTER_FAIL", afterFailBase.body?.quantity === 8);

  // Material stock API
  const stock = await api("/material-stock?status=available", owner.cookie);
  check("MATERIAL_STOCK_LIST", stock.status === 200 && (stock.body?.length ?? 0) >= 3);

  // Material cannot have barcode via finished guard
  const matWithProduct = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Guard Test"),
      totalAmount: 1000,
      amountPaid: 0,
      items: [{
        ...lineItem("material", { net: 0.1 }),
        newProduct: { name: "Should Fail", category: "rings", purity: "22K", weight: 0.1 },
      }],
    }),
  });
  check("MATERIAL_BLOCKS_NEW_PRODUCT", matWithProduct.status === 400);

  console.log(`\nE2E_PURCHASES: ${exitCode === 0 ? "PASS" : "FAIL"} (${passed} passed, ${failed} failed)`);
} catch (err) {
  console.error("E2E_PURCHASES_ERROR:", err.message);
  exitCode = 1;
} finally {
  try {
    const owner = await loginOwner();
    await cleanupTracked(tracker, owner.cookie);
  } catch (cleanupErr) {
    console.error("E2E_CLEANUP_FAILED:", cleanupErr.message);
    if (exitCode === 0) exitCode = 1;
  }
}

process.exit(exitCode);
