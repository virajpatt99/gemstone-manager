import {
  api,
  cleanupTracked,
  createTracker,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
  track,
} from "./e2e-helpers.mjs";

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

function lineItem(overrides = {}) {
  const rate = overrides.rate ?? 65000;
  const net = overrides.net ?? 0.15;
  const metalValue = rate * net;
  return {
    intakeType: "material",
    metalType: overrides.metal ?? "gold",
    purity: overrides.purity ?? "22K",
    pcs: 1,
    netWeight: String(net),
    grossWeight: String(net + 0.01),
    metalRate: String(rate),
    metalValue,
    makingChargeType: "fixed",
    makingChargeValue: "0",
    makingChargeAmount: 0,
    gstAmount: 0,
    lineTotal: metalValue,
    description: overrides.description,
    item_type_key: overrides.itemTypeKey,
  };
}

try {
  const owner = await loginOwner();
  check("LOGIN", owner.status === 200);

  const purchasesBefore = await api("/purchases", owner.cookie);
  const purchaseCountBefore = Array.isArray(purchasesBefore.body) ? purchasesBefore.body.length : 0;

  const matLine = lineItem({
    description: e2eName("Direct Material Necklace"),
    itemTypeKey: "jhumka",
    net: 10.2,
  });
  const purchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Material Seller"),
      supplierMobile: e2eMobile("7"),
      totalAmount: matLine.lineTotal,
      gstAmount: 0,
      amountPaid: matLine.lineTotal,
      items: [matLine],
    }),
  });
  track(tracker, "purchases", purchase.body?.id);
  check("MATERIAL_PURCHASE", purchase.status === 201);

  const purchaseId = purchase.body?.id;
  const lotId = purchase.body?.items?.[0]?.material_lot_id ?? purchase.body?.items?.[0]?.materialLotId;
  check("LOT_CREATED", !!lotId, `lot=${lotId}`);

  const purchaseBefore = await api(`/purchases/${purchaseId}`, owner.cookie);
  const supplierBefore = purchaseBefore.body?.supplier_name ?? purchaseBefore.body?.supplierName;
  const totalBefore = purchaseBefore.body?.total_amount ?? purchaseBefore.body?.totalAmount;

  const sources = await api("/material-finished-products/sources", owner.cookie);
  check(
    "SOURCE_LIST_INCLUDES_LOT",
    Array.isArray(sources.body) && sources.body.some((s) => s.materialLotId === lotId),
  );

  const createDirect = await api("/material-finished-products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId,
      name: e2eName("Gold Necklace"),
      item_type_key: "haar",
      category: "necklaces",
      metal_type: "gold",
      purity: "22K",
      weight: 9.85,
      gross_weight: 10,
      quantity: 1,
      making_charge: 500,
      making_charge_type: "fixed",
    }),
  });
  track(tracker, "products", createDirect.body?.id);
  check("PRODUCT_CREATED", createDirect.status === 201, `id=${createDirect.body?.id}`);
  check("AUTO_BARCODE", /^MLJ\d{8}$/.test(createDirect.body?.barcode ?? ""), createDirect.body?.barcode);
  check("LINKS_LOT", createDirect.body?.source_material_lot_id === lotId);
  check("LINKS_PURCHASE_ITEM", !!createDirect.body?.source_purchase_item_id);
  check("ORIGIN_MATERIAL_LOT", createDirect.body?.origin_type === "material_lot");
  check("TOTAL_CONSUMPTION", parseFloat(createDirect.body?.total_material_consumption) === 9.85);

  const lotPartial = await api(`/material-stock/${lotId}`, owner.cookie);
  check("LOT_PARTIALLY_CONSUMED", lotPartial.body?.status === "partially_consumed");

  const purchaseAfter = await api(`/purchases/${purchaseId}`, owner.cookie);
  check(
    "PURCHASE_UNCHANGED",
    (purchaseAfter.body?.supplier_name ?? purchaseAfter.body?.supplierName) === supplierBefore &&
      String(purchaseAfter.body?.total_amount ?? purchaseAfter.body?.totalAmount) === String(totalBefore),
  );

  const purchasesAfter = await api("/purchases", owner.cookie);
  check("NO_NEW_PURCHASE", (Array.isArray(purchasesAfter.body) ? purchasesAfter.body.length : 0) === purchaseCountBefore + 1);

  const productSearch = await api(`/products?search=${encodeURIComponent(createDirect.body.barcode)}`, owner.cookie);
  check(
    "PRODUCT_SEARCHABLE",
    Array.isArray(productSearch.body) && productSearch.body.some((p) => p.id === createDirect.body.id),
  );

  const matLineNoCat = lineItem({ description: e2eName("Nathni Material"), net: 0.09, itemTypeKey: "nathni" });
  const purchaseNoCat = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("NoCat Seller"),
      totalAmount: matLineNoCat.lineTotal,
      gstAmount: 0,
      amountPaid: matLineNoCat.lineTotal,
      items: [matLineNoCat],
    }),
  });
  track(tracker, "purchases", purchaseNoCat.body?.id);
  const lotNoCat = purchaseNoCat.body?.items?.[0]?.material_lot_id;
  check("NO_CAT_PURCHASE", purchaseNoCat.status === 201);

  const createNoCat = await api("/material-finished-products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotNoCat,
      item_type_key: "nathni",
      metal_type: "gold",
      purity: "22K",
      weight: 0.08,
      quantity: 1,
    }),
  });
  track(tracker, "products", createNoCat.body?.id);
  check("NO_CATEGORY_CREATED", createNoCat.status === 201);
  check("NO_CATEGORY_NULL", createNoCat.body?.category == null);

  const matLine2 = lineItem({ description: e2eName("Refined Material"), net: 8.4, itemTypeKey: "vinti" });
  const purchase2 = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Refine Seller"),
      totalAmount: matLine2.lineTotal,
      gstAmount: 0,
      amountPaid: matLine2.lineTotal,
      items: [matLine2],
    }),
  });
  track(tracker, "purchases", purchase2.body?.id);
  const lotId2 = purchase2.body?.items?.[0]?.material_lot_id;
  const refine = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId2,
      inputWeight: 8.4,
      outputWeight: 8.2,
      outputPurity: "22K",
    }),
  });
  const refinementId = refine.body?.id;
  const resultingLotId = refine.body?.resultingMaterialLot?.id ?? refine.body?.resulting_material_lot?.id;
  check("REFINEMENT_CREATED", refine.status === 201, refine.body?.refinement_number);
  check("RESULTING_LOT", !!resultingLotId);

  const createFromRef = await api("/material-finished-products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: resultingLotId,
      name: e2eName("Refined Ring"),
      item_type_key: "vinti",
      category: "rings",
      metal_type: "gold",
      purity: "22K",
      weight: 8.2,
      quantity: 1,
    }),
  });
  track(tracker, "products", createFromRef.body?.id);
  check("PRODUCT_FROM_REFINEMENT", createFromRef.status === 201);
  check("LINKS_RESULTING_LOT", createFromRef.body?.source_material_lot_id === resultingLotId);
  check("LINKS_REFINEMENT", createFromRef.body?.source_refinement_id === refinementId);
  check("ORIGIN_REFINEMENT", createFromRef.body?.origin_type === "material_refinement");

  const refineAfter = await api(`/material-refinements/${refinementId}`, owner.cookie);
  check("REFINEMENT_LINKS_PRODUCT", refineAfter.body?.resulting_product_id === createFromRef.body?.id);

  const resultingAfter = await api(`/material-stock/${resultingLotId}`, owner.cookie);
  check("RESULTING_LOT_CONSUMED", resultingAfter.body?.status === "consumed");

  const lot2After = await api(`/material-stock/${lotId2}`, owner.cookie);
  check("SOURCE_LOT_CONSUMED", lot2After.body?.status === "consumed");

  const custRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Finish Cust"), mobile: e2eMobile("6") }),
  });
  track(tracker, "customers", custRec.body?.id);
  await api(`/customers/${custRec.body.id}/create-account`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ pin: "5678" }),
  });
  const custSession = await login(custRec.body.mobile, "5678");
  const matLine3 = lineItem({ net: 0.08 });
  const purchase3 = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Cust Block"),
      totalAmount: matLine3.lineTotal,
      gstAmount: 0,
      amountPaid: 0,
      items: [matLine3],
    }),
  });
  track(tracker, "purchases", purchase3.body?.id);
  const lotId3 = purchase3.body?.items?.[0]?.material_lot_id;
  const custCreate = await api("/material-finished-products", custSession.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId3,
      name: e2eName("Blocked"),
      category: "rings",
      metal_type: "gold",
      purity: "22K",
      weight: 0.07,
      quantity: 1,
    }),
  });
  check("CUSTOMER_FORBIDDEN", custCreate.status === 403);

  console.log(`\nE2E_MATERIAL_FINISHED_PRODUCT: ${exitCode === 0 ? "PASS" : "FAIL"} (${passed} passed, ${failed} failed)`);
} catch (err) {
  console.error("E2E_MATERIAL_FINISHED_PRODUCT_ERROR:", err.message);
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
