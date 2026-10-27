import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { api, assertSqlTargetIsVerifyDb, cleanupTracked, createTracker, e2eMobile, e2eName, login, loginOwner, track, createProductWithStock } from "./e2e-helpers.mjs";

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
  const net = overrides.net ?? 10.5;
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
    item_type_key: overrides.itemTypeKey ?? "jhumka",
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

  const matLine = lineItem({ description: e2eName("Phase1 Refine"), net: 10.5 });
  const purchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Phase1 Seller"),
      supplierMobile: e2eMobile("8"),
      totalAmount: matLine.lineTotal,
      gstAmount: 0,
      amountPaid: matLine.lineTotal,
      items: [matLine],
    }),
  });
  track(tracker, "purchases", purchase.body?.id);
  check("MATERIAL_PURCHASE", purchase.status === 201);

  const purchaseId = purchase.body?.id;
  const lotId = purchase.body?.items?.[0]?.material_lot_id;
  const purchaseItemId = purchase.body?.items?.[0]?.id;

  const lotBefore = await api(`/material-stock/${lotId}`, owner.cookie);
  const originalNet = lotBefore.body?.net_weight;
  const originalPurity = lotBefore.body?.purity;
  check("LOT_HAS_REMAINING", parseFloat(lotBefore.body?.remaining_net_weight) === 10.5);

  const refine = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId,
      inputWeight: 10.5,
      outputWeight: 10.2,
      outputPurity: "22K",
      notes: e2eName("Phase1 refine"),
    }),
  });
  check("REFINE_CREATED", refine.status === 201, refine.body?.refinement_number);
  check("INPUT_WEIGHT", String(refine.body?.input_weight) === "10.500");
  check("OUTPUT_WEIGHT", String(refine.body?.output_weight) === "10.200");
  check("WASTAGE", String(refine.body?.wastage_weight) === "0.300");

  const resultingLotId = refine.body?.resultingMaterialLot?.id ?? refine.body?.resulting_material_lot?.id;
  check("RESULTING_LOT_CREATED", !!resultingLotId);

  const sourceAfter = await api(`/material-stock/${lotId}`, owner.cookie);
  check("SOURCE_CONSUMED", sourceAfter.body?.status === "consumed");
  check("SOURCE_REMAINING_ZERO", parseFloat(sourceAfter.body?.remaining_net_weight) === 0);
  check("ORIGINAL_NET_UNCHANGED", sourceAfter.body?.net_weight === originalNet);
  check("ORIGINAL_PURITY_UNCHANGED", sourceAfter.body?.purity === originalPurity);

  const resultingLot = await api(`/material-stock/${resultingLotId}`, owner.cookie);
  check("RESULTING_LOT_ORIGIN", resultingLot.body?.lot_origin === "refinement");
  check("RESULTING_PURITY", resultingLot.body?.purity === "22K");
  check("RESULTING_REMAINING", parseFloat(resultingLot.body?.remaining_net_weight) === 10.2);
  check("RESULTING_PARENT_LINK", resultingLot.body?.parent_material_lot_id === lotId);

  const badPurity = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId,
      inputWeight: 1,
      outputWeight: 0.9,
      outputPurity: "INVALID",
    }),
  });
  check("INVALID_PURITY_REJECTED", badPurity.status === 400);

  const matLine2 = lineItem({ description: e2eName("Phase1 Multi"), net: 12 });
  const purchase2 = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Multi Seller"),
      totalAmount: matLine2.lineTotal,
      gstAmount: 0,
      amountPaid: matLine2.lineTotal,
      items: [matLine2],
    }),
  });
  track(tracker, "purchases", purchase2.body?.id);
  const lotId2 = purchase2.body?.items?.[0]?.material_lot_id;

  const refine2 = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId2,
      inputWeight: 12,
      outputWeight: 11.5,
      outputPurity: "22K",
    }),
  });
  const resultingLotId2 = refine2.body?.resultingMaterialLot?.id ?? refine2.body?.resulting_material_lot?.id;

  const product1 = await api("/material-finished-products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: resultingLotId2,
      item_type_key: "haar",
      metal_type: "gold",
      purity: "22K",
      weight: 5,
      quantity: 2,
    }),
  });
  track(tracker, "products", product1.body?.id);
  check("PRODUCT_QTY_WEIGHT", product1.status === 201);
  check("TOTAL_CONSUMPTION_10G", parseFloat(product1.body?.total_material_consumption) === 10);
  check("LINKS_RESULTING_LOT", product1.body?.source_material_lot_id === resultingLotId2);
  check("LINKS_REFINEMENT", product1.body?.source_refinement_id === refine2.body?.id);
  check("LINKS_PURCHASE_ITEM", product1.body?.source_purchase_item_id === purchase2.body?.items?.[0]?.id);

  const resultingAfter1 = await api(`/material-stock/${resultingLotId2}`, owner.cookie);
  check("PARTIAL_REMAINING", parseFloat(resultingAfter1.body?.remaining_net_weight) === 1.5);
  check("PARTIAL_STATUS", resultingAfter1.body?.status === "partially_consumed");

  const product2 = await api("/material-finished-products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: resultingLotId2,
      item_type_key: "vinti",
      metal_type: "gold",
      purity: "22K",
      weight: 1.5,
      quantity: 1,
    }),
  });
  track(tracker, "products", product2.body?.id);
  check("SECOND_PRODUCT_OK", product2.status === 201);

  const overConsume = await api("/material-finished-products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: resultingLotId2,
      item_type_key: "vinti",
      metal_type: "gold",
      purity: "22K",
      weight: 1,
      quantity: 1,
    }),
  });
  check("CANNOT_OVER_CONSUME", overConsume.status === 400);

  const matLine3 = lineItem({ description: e2eName("Phase1 Direct"), net: 5 });
  const purchase3 = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Direct Seller"),
      totalAmount: matLine3.lineTotal,
      gstAmount: 0,
      amountPaid: matLine3.lineTotal,
      items: [matLine3],
    }),
  });
  track(tracker, "purchases", purchase3.body?.id);
  const lotId3 = purchase3.body?.items?.[0]?.material_lot_id;

  const directProduct = await api("/material-finished-products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId3,
      item_type_key: "nathni",
      metal_type: "gold",
      purity: "22K",
      weight: 2.5,
      quantity: 2,
    }),
  });
  track(tracker, "products", directProduct.body?.id);
  check("DIRECT_PATH_WORKS", directProduct.status === 201);
  check("DIRECT_CONSUMPTION", parseFloat(directProduct.body?.total_material_consumption) === 5);

  const matLine4 = lineItem({ description: e2eName("Phase1 Over Refine"), net: 3 });
  const purchase4 = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Over Refine"),
      totalAmount: matLine4.lineTotal,
      gstAmount: 0,
      amountPaid: matLine4.lineTotal,
      items: [matLine4],
    }),
  });
  track(tracker, "purchases", purchase4.body?.id);
  const lotId4 = purchase4.body?.items?.[0]?.material_lot_id;

  const overRefine = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId4,
      inputWeight: 5,
      outputWeight: 4,
      outputPurity: "22K",
    }),
  });
  check("CANNOT_REFINE_OVER_REMAINING", overRefine.status === 400);

  const badOutput = await api("/material-refinements", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      materialLotId: lotId4,
      inputWeight: 2,
      outputWeight: 3,
      outputPurity: "22K",
    }),
  });
  check("OUTPUT_EXCEEDS_INPUT", badOutput.status === 400);

  loadEnv();
  if (process.env.DATABASE_URL) {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    await assertSqlTargetIsVerifyDb(client);

    const legacyPurchase = await api("/purchases", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        purchaseDate: new Date().toISOString().split("T")[0],
        supplierName: e2eName("Legacy Seller"),
        totalAmount: lineItem({ net: 2 }).lineTotal,
        gstAmount: 0,
        amountPaid: 0,
        items: [lineItem({ net: 2, description: e2eName("Legacy Lot") })],
      }),
    });
    track(tracker, "purchases", legacyPurchase.body?.id);
    const legacyLotId = legacyPurchase.body?.items?.[0]?.material_lot_id;

    const legacyRefNum = `REF-L${Date.now().toString().slice(-5)}`;
    await client.query(
      `INSERT INTO material_refinements (refinement_number, material_lot_id, purchase_id, purchase_item_id, notes)
       VALUES ($1, $2, $3, $4, $5)`,
      [legacyRefNum, legacyLotId, legacyPurchase.body.id, legacyPurchase.body.items[0].id, "legacy test"],
    );
    await client.query(`UPDATE material_stock_lots SET status = 'processed' WHERE id = $1`, [legacyLotId]);
    const legacyRef = await client.query(
      `SELECT id FROM material_refinements WHERE material_lot_id = $1 AND refinement_number = $2`,
      [legacyLotId, legacyRefNum],
    );
    const legacyRefId = legacyRef.rows[0]?.id;

    const legacyProduct = await api("/material-finished-products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        refinementId: legacyRefId,
        item_type_key: "jhumka",
        metal_type: "gold",
        purity: "22K",
        weight: 1.5,
        quantity: 1,
      }),
    });
    track(tracker, "products", legacyProduct.body?.id);
    check("LEGACY_REFINEMENT_WORKS", legacyProduct.status === 201);
    check("LEGACY_ORIGIN", legacyProduct.body?.origin_type === "material_refinement");

    await client.end();
  } else {
    check("LEGACY_REFINEMENT_WORKS", true, "skipped (no DB)");
  }

  check("TRACEABILITY_PURCHASE", !!purchaseId && !!purchaseItemId);

  console.log(`\nE2E_MATERIAL_REFINEMENT_PHASE1: ${exitCode === 0 ? "PASS" : "FAIL"} (${passed} passed, ${failed} failed)`);
} catch (err) {
  console.error("E2E_MATERIAL_REFINEMENT_PHASE1_ERROR:", err.message);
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
