/**
 * E2E: Inventory, material stock and purchase reports (I5).
 * Run: node scripts/e2e-inventory-reports.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { E2E_PREFIX, api, cleanupTracked, createTracker, e2eBarcode, e2eMobile, e2eName, login, loginOwner, track, createProductWithStock } from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "artifacts", "api-server", "package.json"));
const XLSX = require("xlsx");

const tracker = createTracker();
let exitCode = 0;
let passed = 0;
let failed = 0;

const rate = 125000;
const today = new Date().toISOString().split("T")[0];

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

function round(v) {
  return Math.round(v * 1000) / 1000;
}

function computeLine(netWeight, pcs = 1, mcPct = 20) {
  const net = parseFloat(netWeight);
  const p = Math.max(1, pcs);
  const metalValue = rate * net * p;
  const making = (metalValue * mcPct) / 100;
  const taxable = metalValue + making;
  const gst = taxable * 0.03;
  return {
    metalValue: Math.round(metalValue * 100) / 100,
    makingChargeAmount: Math.round(making * 100) / 100,
    taxableValue: Math.round(taxable * 100) / 100,
    gstAmount: Math.round(gst * 100) / 100,
    lineTotal: Math.round((taxable + gst) * 100) / 100,
  };
}

function buildSaleItem(productId, name, netWeight, pcs = 1) {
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

function matLine(overrides = {}) {
  const net = overrides.net ?? 5;
  const pcs = overrides.pcs ?? 1;
  const ratePerG = overrides.rate ?? 65000;
  const metalValue = ratePerG * net * pcs;
  return {
    intakeType: "material",
    metalType: "gold",
    purity: "22K",
    pcs,
    netWeight: String(net),
    grossWeight: String(net + 0.01),
    metalRate: String(ratePerG),
    metalValue,
    makingChargeType: "fixed",
    makingChargeValue: "0",
    makingChargeAmount: 0,
    gstAmount: 0,
    lineTotal: metalValue,
    description: overrides.description ?? e2eName("Material"),
    item_type_key: overrides.itemTypeKey ?? "jhumka",
  };
}

async function reportRows(cookie, path, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const res = await api(`${path}${qs ? `?${qs}` : ""}`, cookie);
  return { status: res.status, rows: res.body?.rows ?? [], body: res.body };
}

async function fetchExportRows(cookie, type, params = {}) {
  const p = new URLSearchParams({ type, ...params });
  const res = await fetch(`http://127.0.0.1:8080/api/reports/inventory-export?${p}`, {
    headers: { Cookie: cookie },
  });
  if (!res.ok) return { status: res.status, rows: [] };
  const buf = Buffer.from(await res.arrayBuffer());
  const wb = XLSX.read(buf, { type: "buffer" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet);
  return { status: res.status, rows };
}

function findRow(rows, pred) {
  return rows.find(pred);
}

function i18nKeysPresent() {
  const src = fs.readFileSync(
    path.join(root, "artifacts", "jewelry-shop", "src", "lib", "i18n.ts"),
    "utf8",
  );
  const keys = [
    "invReportProductStock",
    "invReportMaterialStock",
    "invReportPurchases",
    "reportTabInventory",
  ];
  const langs = ["exportFailed:", "exportFailed: \"નિકાસ", "exportFailed: \"निर्यात"];
  const allKeys = keys.every((k) => src.includes(`${k}:`));
  const allLangs = langs.every((marker) => src.includes(marker));
  return allKeys && allLangs;
}

try {
  const owner = await loginOwner();
  check("LOGIN", owner.status === 200);

  const wrkMobile = e2eMobile("8");
  const custMobile = e2eMobile("7");
  const wrk = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Inv Worker"), mobile: wrkMobile, pin: "1234", role: "worker" }),
  });
  track(tracker, "users", wrk.body?.id);
  const wrkSession = await login(wrkMobile, "1234");

  const custRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Inv Customer"), mobile: custMobile, city: "E2E" }),
  });
  track(tracker, "customers", custRec.body?.id);
  const custUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Inv Customer User"),
      mobile: custMobile,
      pin: "1234",
      role: "customer",
      customerId: custRec.body?.id,
    }),
  });
  track(tracker, "users", custUser.body?.id);
  const custSession = await login(custMobile, "1234");

  const productBarcode = e2eBarcode("INV-STOCK");
  const product = await createProductWithStock(owner.cookie, {
      name: e2eName("Inv Report Ring"),
      category: "rings",
      weight: 2.5,
      purity: "22K",
      quantity: 3,
      metal_type: "gold",
      barcode: productBarcode,
    });
  track(tracker, "products", product.body?.id);
  check("PRODUCT_CREATED", product.status === 201);

  const sellerName = e2eName("Report Seller");
  const matPurchaseLine = matLine({ description: e2eName("Inv Mat 2x5g"), pcs: 2, net: 5 });
  const matPurchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      billNumber: e2eBarcode("INV-MAT"),
      purchaseDate: today,
      supplierName: sellerName,
      supplierMobile: e2eMobile("9"),
      totalAmount: matPurchaseLine.lineTotal,
      gstAmount: 0,
      amountPaid: 0,
      items: [matPurchaseLine],
    }),
  });
  track(tracker, "purchases", matPurchase.body?.id);
  check("MATERIAL_PURCHASE", matPurchase.status === 201);
  const matLotId = matPurchase.body?.items?.[0]?.material_lot_id ?? matPurchase.body?.items?.[0]?.materialLotId;

  const refineLotLine = matLine({ description: e2eName("Refine Source"), net: 10.5 });
  const refinePurchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: today,
      supplierName: e2eName("Refine Seller"),
      supplierMobile: e2eMobile("6"),
      totalAmount: refineLotLine.lineTotal,
      gstAmount: 0,
      amountPaid: refineLotLine.lineTotal,
      items: [refineLotLine],
    }),
  });
  track(tracker, "purchases", refinePurchase.body?.id);
  const refineLotId = refinePurchase.body?.items?.[0]?.material_lot_id ?? refinePurchase.body?.items?.[0]?.materialLotId;

  const refine = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: refineLotId,
      inputWeight: 10.5,
      outputWeight: 10.2,
      outputPurity: "22K",
    }),
  });
  check("REFINEMENT", refine.status === 201);

  const fpProduct = await api("/material-finished-products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: matLotId,
      name: e2eName("Inv Trace Necklace"),
      item_type_key: "haar",
      category: "necklaces",
      metal_type: "gold",
      purity: "22K",
      weight: 4.5,
      gross_weight: 4.6,
      quantity: 1,
      making_charge: 500,
      making_charge_type: "fixed",
    }),
  });
  track(tracker, "products", fpProduct.body?.id);
  check("FINISHED_PRODUCT", fpProduct.status === 201);

  const saleItem = buildSaleItem(product.body.id, product.body.name, "2.5", 1);
  const sale = await api("/sales", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      customerId: custRec.body.id,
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
  check("SALE", sale.status === 201);

  const statsBeforeVoid = await api("/reports/metal-stats", owner.cookie);
  const dailyBefore = statsBeforeVoid.body?.daily?.reduce((a, m) => a + m.totalAmount, 0) ?? 0;

  const voidRes = await api(`/sales/${sale.body.id}/void`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ reason: e2eName("Void for report test") }),
  });
  check("SALE_VOID", voidRes.status === 200);

  const statsAfterVoid = await api("/reports/metal-stats", owner.cookie);
  const dailyAfter = statsAfterVoid.body?.daily?.reduce((a, m) => a + m.totalAmount, 0) ?? 0;
  check("VOID_EXCLUDED_REVENUE", dailyAfter <= dailyBefore - saleItem.lineTotal + 1, `before=${dailyBefore} after=${dailyAfter}`);

  const exSold = await createProductWithStock(owner.cookie, {
      name: e2eName("Ex Sold"),
      category: "rings",
      metal_type: "gold",
      purity: "22K",
      weight: "0.15",
      quantity: 2,
      barcode: e2eBarcode("EX-SOLD"),
  });
  track(tracker, "products", exSold.body?.id);
  const exRepl = await createProductWithStock(owner.cookie, {
      name: e2eName("Ex Repl"),
      category: "rings",
      metal_type: "gold",
      purity: "22K",
      weight: "0.15",
      quantity: 2,
      barcode: e2eBarcode("EX-REPL"),
  });
  track(tracker, "products", exRepl.body?.id);

  const exSaleItem = buildSaleItem(exSold.body.id, exSold.body.name, "0.15", 1);
  const exSale = await api("/sales", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      customerId: custRec.body.id,
      saleDate: today,
      totalAmount: exSaleItem.lineTotal,
      advancePaid: exSaleItem.lineTotal,
      paymentMethod: "cash",
      metalRate: rate,
      gstAmount: exSaleItem.gstAmount,
      items: [exSaleItem],
    }),
  });
  track(tracker, "sales", exSale.body?.id);
  const elig = await api(`/sales/${exSale.body.id}/exchange-eligibility`, owner.cookie);
  const returnedItem = elig.body?.items?.[0];
  const replCalc = computeLine("0.15", 1);
  const replacement = {
    productId: exRepl.body.id,
    metalType: "gold",
    quantity: 1,
    weight: "0.15",
    purity: "22K",
    description: exRepl.body.name,
    metalRate: String(rate),
    metalValue: String(replCalc.metalValue),
    makingChargeType: "percentage",
    makingChargeValue: "20",
    makingChargeAmount: String(replCalc.makingChargeAmount),
    taxableValue: String(replCalc.taxableValue),
    gstAmount: String(replCalc.gstAmount),
    lineTotal: String(replCalc.lineTotal),
  };
  const exDraft = await api("/exchanges", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      originalSaleId: exSale.body.id,
      exchangeDate: today,
      originalValueUsed: returnedItem?.suggestedExchangeValue ?? exSaleItem.lineTotal,
      replacementValue: replCalc.lineTotal,
      returnedItems: [{
        saleItemId: returnedItem?.saleItemId ?? returnedItem?.id,
        productId: exSold.body.id,
        quantity: 1,
        weight: "0.15",
        exchangeValue: returnedItem?.suggestedExchangeValue ?? exSaleItem.lineTotal,
        eligibilityConfirmed: true,
      }],
      replacementItems: [replacement],
    }),
  });
  track(tracker, "exchanges", exDraft.body?.id);
  const exConfirm = await api(`/exchanges/${exDraft.body?.id}/confirm`, owner.cookie, { method: "POST" });
  check("EXCHANGE", exConfirm.status === 200);

  const qtyBeforeReports = (await api(`/products/${product.body.id}`, owner.cookie)).body?.quantity;

  const search = productBarcode;
  const prodStock = await reportRows(owner.cookie, "/reports/product-stock", { search });
  check("PRODUCT_STOCK_HTTP", prodStock.status === 200);
  const prodRow = findRow(prodStock.rows, (r) => r.barcode === productBarcode);
  check("PRODUCT_STOCK_QTY", prodRow?.quantity === 3, `qty=${prodRow?.quantity}`);
  check(
    "PRODUCT_TOTAL_WEIGHT",
    round(parseFloat(prodRow?.total_weight)) === round(3 * 2.5),
    `total=${prodRow?.total_weight}`,
  );

  const matStock = await reportRows(owner.cookie, "/reports/material-stock", { search: E2E_PREFIX });
  check("MATERIAL_STOCK_HTTP", matStock.status === 200);
  const matRow = findRow(matStock.rows, (r) => Number(r.id) === Number(matLotId));
  check("MATERIAL_REMAINING", parseFloat(matRow?.remaining_weight ?? 0) > 0, `remaining=${matRow?.remaining_weight}`);

  const purchasesReport = await reportRows(owner.cookie, "/reports/purchases-report", {
    search: sellerName,
    from: today,
    to: today,
  });
  const purchaseRow = findRow(purchasesReport.rows, (r) => r.seller_source === sellerName && Number(r.quantity) === 2);
  check("PURCHASE_2X5G_TOTAL", round(parseFloat(purchaseRow?.total_weight ?? 0)) === 10, `tw=${purchaseRow?.total_weight}`);
  check("PURCHASE_SELLER_SOURCE", purchaseRow?.seller_source === sellerName);

  const payables = await reportRows(owner.cookie, "/reports/purchase-payables", { search: sellerName });
  const payableRow = findRow(payables.rows, (r) => r.seller_source === sellerName);
  check(
    "PURCHASE_PAYABLE_BALANCE",
    !!payableRow
      && parseFloat(payableRow.remaining_amount) > 0
      && parseFloat(payableRow.remaining_amount) === parseFloat(payableRow.total_amount),
    `remaining=${payableRow?.remaining_amount} total=${payableRow?.total_amount}`,
  );

  const matMov = await reportRows(owner.cookie, "/reports/material-movements", {
    from: today,
    to: today,
    movementType: "refinement_input",
  });
  check(
    "REFINEMENT_INPUT_MOVEMENT",
    matMov.rows.some((r) => r.movement_type === "refinement_input" && parseFloat(r.weight_delta) < 0),
  );

  const matMovOut = await reportRows(owner.cookie, "/reports/material-movements", {
    from: today,
    to: today,
    movementType: "refinement_output",
  });
  check(
    "REFINEMENT_OUTPUT_MOVEMENT",
    matMovOut.rows.some((r) => r.movement_type === "refinement_output" && parseFloat(r.weight_delta) > 0),
  );

  const matConsume = await reportRows(owner.cookie, "/reports/material-movements", {
    from: today,
    to: today,
    movementType: "finished_product_consumption",
  });
  check(
    "FINISHED_PRODUCT_CONSUMPTION",
    matConsume.rows.some((r) => r.movement_type === "finished_product_consumption"),
  );

  const stockMov = await reportRows(owner.cookie, "/reports/stock-movements", {
    from: today,
    to: today,
    movementType: "sale",
    search,
  });
  check("SALE_NEGATIVE_MOVEMENT", stockMov.rows.some((r) => r.movement_type === "sale" && Number(r.quantity_delta) < 0));

  const voidMov = await reportRows(owner.cookie, "/reports/stock-movements", {
    from: today,
    to: today,
    movementType: "sale_void",
    search,
  });
  check("SALE_VOID_POSITIVE_MOVEMENT", voidMov.rows.some((r) => r.movement_type === "sale_void" && Number(r.quantity_delta) > 0));

  const exReturnMov = await reportRows(owner.cookie, "/reports/stock-movements", {
    from: today,
    to: today,
    movementType: "exchange_return",
  });
  const exReplMov = await reportRows(owner.cookie, "/reports/stock-movements", {
    from: today,
    to: today,
    movementType: "exchange_replacement",
  });
  check("EXCHANGE_RETURN_MOVEMENT", exReturnMov.rows.some((r) => r.movement_type === "exchange_return"));
  check("EXCHANGE_REPLACEMENT_MOVEMENT", exReplMov.rows.some((r) => r.movement_type === "exchange_replacement"));

  const refinements = await reportRows(owner.cookie, "/reports/refinements-report", { from: today, to: today });
  const refRow = findRow(refinements.rows, (r) => r.refinement_number === refine.body?.refinement_number);
  check("REFINEMENT_WEIGHTS", round(parseFloat(refRow?.input_weight)) === 10.5 && round(parseFloat(refRow?.output_weight)) === 10.2);

  const trace = await reportRows(owner.cookie, "/reports/finished-product-trace", {
    search: fpProduct.body?.barcode ?? "",
  });
  check(
    "FINISHED_PRODUCT_TRACE",
    trace.rows.some((r) => r.barcode === fpProduct.body?.barcode && Number(r.source_material_lot_id) === Number(matLotId)),
  );

  const exchangesReport = await reportRows(owner.cookie, "/reports/exchanges-report", { from: today, to: today });
  check(
    "EXCHANGE_REPORT",
    exchangesReport.rows.some((r) => Number(r.id) === Number(exDraft.body?.id)),
  );

  const dateFiltered = await reportRows(owner.cookie, "/reports/stock-movements", { from: today, to: today });
  const noDateFilter = await reportRows(owner.cookie, "/reports/stock-movements", {});
  check("DATE_FILTER", dateFiltered.rows.length <= noDateFilter.rows.length);

  check("I18N_KEYS", i18nKeysPresent());

  const jsonFiltered = await reportRows(owner.cookie, "/reports/product-stock", { search });
  const xlsxFiltered = await fetchExportRows(owner.cookie, "product-stock", { search });
  check("EXPORT_HTTP", xlsxFiltered.status === 200);
  check(
    "EXPORT_MATCHES_FILTER",
    xlsxFiltered.rows.length === jsonFiltered.rows.length,
    `json=${jsonFiltered.rows.length} xlsx=${xlsxFiltered.rows.length}`,
  );

  const wrkReport = await reportRows(wrkSession.cookie, "/reports/product-stock");
  const custReport = await reportRows(custSession.cookie, "/reports/product-stock");
  const mgrReport = await reportRows(owner.cookie, "/reports/product-stock");
  check("WORKER_FORBIDDEN", wrkReport.status === 403);
  check("CUSTOMER_FORBIDDEN", custReport.status === 403);
  check("OWNER_ALLOWED", mgrReport.status === 200);

  await reportRows(owner.cookie, "/reports/reconciliation");
  const invSummary = await api("/reports/inventory-summary", owner.cookie);
  check(
    "INVENTORY_SUMMARY_FINISHED_GRAMS",
    invSummary.status === 200 && parseFloat(invSummary.body?.totalProductWeight ?? 0) >= 0,
    `totalProductWeight=${invSummary.body?.totalProductWeight}`,
  );
  check(
    "STOCK_MOVEMENTS_WEIGHT_COLUMNS",
    stockMov.rows.length === 0 || (
      stockMov.rows[0].weight_per_piece != null && stockMov.rows[0].movement_weight_grams != null
    ),
    stockMov.rows[0] ? Object.keys(stockMov.rows[0]).join(",") : "no rows",
  );
  const qtyAfterReports = (await api(`/products/${product.body.id}`, owner.cookie)).body?.quantity;
  check("REPORTS_READ_ONLY", qtyBeforeReports === qtyAfterReports, `before=${qtyBeforeReports} after=${qtyAfterReports}`);

  console.log(`\nE2E_INVENTORY_REPORTS: ${exitCode === 0 ? "PASS" : "FAIL"} (${passed} passed, ${failed} failed)`);
} catch (err) {
  console.error("E2E_INVENTORY_REPORTS_ERROR:", err.message);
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
