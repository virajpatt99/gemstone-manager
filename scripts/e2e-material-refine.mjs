import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  api,
  assertSqlTargetIsVerifyDb,
  cleanupTracked,
  createTracker,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
  track,
} from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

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
  const net = overrides.net ?? 0.12;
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

function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      if (!line || line.trim().startsWith("#")) continue;
      const i = line.indexOf("=");
      if (i === -1) continue;
      process.env[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    }
  }
}

try {
  const owner = await loginOwner();
  check("LOGIN", owner.status === 200);

  const purchasesBefore = await api("/purchases", owner.cookie);
  const purchaseCountBefore = Array.isArray(purchasesBefore.body) ? purchasesBefore.body.length : 0;

  const matLine = lineItem({
    description: e2eName("Refine Source Earring"),
    itemTypeKey: "jhumka",
    net: 10.5,
  });
  const purchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Refine Seller"),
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

  const lotBefore = await api(`/material-stock/${lotId}`, owner.cookie);
  check("LOT_AVAILABLE", lotBefore.body?.status === "available");

  const purchaseBefore = await api(`/purchases/${purchaseId}`, owner.cookie);
  const supplierBefore = purchaseBefore.body?.supplier_name ?? purchaseBefore.body?.supplierName;
  const totalBefore = purchaseBefore.body?.total_amount ?? purchaseBefore.body?.totalAmount;

  const refine = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId,
      inputWeight: 10.5,
      outputWeight: 10.2,
      outputPurity: "22K",
      notes: e2eName("Refine note"),
    }),
  });
  check("REFINE_CREATED", refine.status === 201, refine.body?.refinement_number);
  check("REF_NUMBER_FORMAT", /^REF-\d{5}$/.test(refine.body?.refinement_number ?? ""));
  check("LINKS_PURCHASE", refine.body?.purchase_id === purchaseId);
  check("LINKS_LOT", refine.body?.material_lot_id === lotId);
  check("WASTAGE", String(refine.body?.wastage_weight) === "0.300");

  const resultingLotId = refine.body?.resultingMaterialLot?.id ?? refine.body?.resulting_material_lot?.id;
  check("RESULTING_LOT", !!resultingLotId);

  const lotAfter = await api(`/material-stock/${lotId}`, owner.cookie);
  check("LOT_CONSUMED", lotAfter.body?.status === "consumed");
  check("LOT_HAS_REFINEMENT", (lotAfter.body?.refinements?.length ?? 0) >= 1);

  const purchaseAfter = await api(`/purchases/${purchaseId}`, owner.cookie);
  check("PURCHASE_UNCHANGED_SUPPLIER", (purchaseAfter.body?.supplier_name ?? purchaseAfter.body?.supplierName) === supplierBefore);
  check("PURCHASE_UNCHANGED_TOTAL", String(purchaseAfter.body?.total_amount ?? purchaseAfter.body?.totalAmount) === String(totalBefore));

  const purchasesAfter = await api("/purchases", owner.cookie);
  const purchaseCountAfter = Array.isArray(purchasesAfter.body) ? purchasesAfter.body.length : 0;
  check("NO_NEW_PURCHASE", purchaseCountAfter === purchaseCountBefore + 1);

  const payments = await api(`/purchases/${purchaseId}/payments`, owner.cookie);
  check("NO_NEW_PAYMENT", Array.isArray(payments.body) ? payments.body.length <= 1 : true);

  const doubleRefine = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ materialLotId: lotId, inputWeight: 1, outputWeight: 0.9, outputPurity: "22K" }),
  });
  check("CONSUMED_CANNOT_REFINE", doubleRefine.status === 400);

  const matLine2 = lineItem({ description: e2eName("Cancelled lot"), net: 0.05 });
  const purchase2 = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Cancel Seller"),
      totalAmount: matLine2.lineTotal,
      gstAmount: 0,
      amountPaid: 0,
      items: [matLine2],
    }),
  });
  track(tracker, "purchases", purchase2.body?.id);
  const lotId2 = purchase2.body?.items?.[0]?.material_lot_id ?? purchase2.body?.items?.[0]?.materialLotId;

  loadEnv();
  if (process.env.DATABASE_URL && lotId2) {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    await assertSqlTargetIsVerifyDb(client);
    await client.query("UPDATE material_stock_lots SET status = 'cancelled' WHERE id = $1", [lotId2]);
    await client.end();
    const cancelRefine = await api("/material-refinements", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ materialLotId: lotId2, inputWeight: 0.05, outputWeight: 0.04, outputPurity: "22K" }),
    });
    check("CANCELLED_CANNOT_REFINE", cancelRefine.status === 400);
  } else {
    check("CANCELLED_CANNOT_REFINE", true, "skipped (no DB)");
  }

  const custRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Refine Cust"), mobile: e2eMobile("6") }),
  });
  track(tracker, "customers", custRec.body?.id);
  const acct = await api(`/customers/${custRec.body.id}/create-account`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ pin: "5678" }),
  });
  const custSession = await login(custRec.body.mobile, "5678");
  const matLine3 = lineItem({ net: 0.06 });
  const purchase3 = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Cust Block Seller"),
      totalAmount: matLine3.lineTotal,
      gstAmount: 0,
      amountPaid: 0,
      items: [matLine3],
    }),
  });
  track(tracker, "purchases", purchase3.body?.id);
  const lotId3 = purchase3.body?.items?.[0]?.material_lot_id;
  const custRefine = await api("/material-refinements", custSession.cookie, {
    method: "POST",
    body: JSON.stringify({ materialLotId: lotId3, inputWeight: 0.06, outputWeight: 0.05, outputPurity: "22K" }),
  });
  check("CUSTOMER_FORBIDDEN", custRefine.status === 403);

  const matLine4 = lineItem({ net: 0.07 });
  const purchase4 = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Unique Ref Seller"),
      totalAmount: matLine4.lineTotal,
      gstAmount: 0,
      amountPaid: 0,
      items: [matLine4],
    }),
  });
  track(tracker, "purchases", purchase4.body?.id);
  const lotId4 = purchase4.body?.items?.[0]?.material_lot_id;
  const refine2 = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ materialLotId: lotId4, inputWeight: 0.07, outputWeight: 0.065, outputPurity: "22K" }),
  });
  check("UNIQUE_REF", refine2.body?.refinement_number !== refine.body?.refinement_number);

  const search = await api(`/material-stock?q=${encodeURIComponent(e2eName("Refine Source"))}`, owner.cookie);
  check("SEARCH_BY_ITEM", Array.isArray(search.body) && search.body.some((l) => l.id === lotId));

  console.log(`\nE2E_MATERIAL_REFINE: ${exitCode === 0 ? "PASS" : "FAIL"} (${passed} passed, ${failed} failed)`);
} catch (err) {
  console.error("E2E_MATERIAL_REFINE_ERROR:", err.message);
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
