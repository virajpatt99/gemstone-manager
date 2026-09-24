/**
 * Focused parity + L2 localization tests (Phases A/B/C).
 * Run: node scripts/e2e-parity-i18n-l2.mjs
 */
import { api, cleanupTracked, createTracker, e2eBarcode, e2eMobile, e2eName, loginOwner, track, createProductWithStock } from "./e2e-helpers.mjs";
import { JEWELLERY_ITEM_TYPES } from "../lib/jewellery-items/src/index.ts";
import { computeTotalMaterialConsumption } from "../artifacts/api-server/src/lib/weightMath.ts";
import { computeReplacementPricing } from "../artifacts/jewelry-shop/src/lib/exchange-pricing.ts";
import { getInvoiceLabels, getPurchasePrintLabels } from "../artifacts/jewelry-shop/src/lib/invoice-i18n.ts";

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${msg}`);
  } else {
    failed++;
    console.error(`  ✗ ${msg}`);
  }
}

console.log("=== Material lot: 2 pcs × 5g = 10g ===");
assert(
  computeTotalMaterialConsumption(5, 2) === 10,
  "weightMath: 2 × 5g = 10g",
);

console.log("\n=== Exchange: 2 × 5g × rate ===");
const exPricing = computeReplacementPricing({
  weight: 5,
  metalRate: 1000,
  quantity: 2,
  makingChargeType: "percentage",
  makingChargeValue: 20,
  overrides: {},
  current: { metalValue: 0, makingChargeAmount: 0, taxableValue: 0, gstAmount: 0, lineTotal: 0 },
});
assert(exPricing.metalValue === 10000, "exchange metalValue = 2 × 5 × 1000");

console.log("\n=== Jewellery gender: long_haar ===");
const longHaar = JEWELLERY_ITEM_TYPES.find((i) => i.key === "long_haar");
assert(longHaar?.gu === "લાંબો હાર", "long_haar Gujarati = લાંબો હાર");
assert(longHaar?.hi === "लंबा हार", "long_haar Hindi = लंबा हार");

console.log("\n=== Invoice labels (EN/GU/HI) ===");
const enInv = getInvoiceLabels("en");
const guInv = getInvoiceLabels("gu");
const hiInv = getInvoiceLabels("hi");
assert(hiInv.salesPerson.includes("विक्रय कर्मचारी"), "Hindi salesPerson = विक्रय कर्मचारी");
assert(!hiInv.salesPerson.startsWith("विक्रेता"), "Hindi salesPerson is not विक्रेता");
assert(guInv.partySignatory === "પક્ષના હસ્તાક્ષર", "Gujarati partySignatory");
assert(guInv.sNo === "ક્રમ", "Gujarati S.No. localized");
assert(`${guInv.metalGold} • 22K` === "સોનું • 22K", "Gujarati metal/purity label parts");
assert(`${hiInv.metalGold} • 22K` === "सोना • 22K", "Hindi metal/purity label parts");

console.log("\n=== Purchase print labels (EN/GU/HI) ===");
assert(getPurchasePrintLabels("en").purchaseBillTitle === "PURCHASE BILL", "EN purchase print title");
assert(getPurchasePrintLabels("gu").sellerDetails === "વિક્રેતા વિગત", "GU purchase print sellerDetails");
assert(getPurchasePrintLabels("hi").netPayable === "शुद्ध देय", "HI purchase print netPayable");

const tracker = createTracker();

try {
  const owner = await loginOwner();
  assert(owner.status === 200, "owner login");

  console.log("\n=== API: material lot remaining weight ===");
  const net = 5;
  const pcs = 2;
  const rate = 65000;
  const metalValue = rate * net * pcs;
  const line = {
    intakeType: "material",
    metalType: "gold",
    purity: "22K",
    pcs,
    netWeight: String(net),
    grossWeight: String(net),
    metalRate: String(rate),
    metalValue,
    makingChargeType: "fixed",
    makingChargeValue: "0",
    makingChargeAmount: 0,
    gstAmount: 0,
    lineTotal: metalValue,
    description: e2eName("Parity Lot"),
  };
  const purchase = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: e2eName("Parity Seller"),
      supplierMobile: e2eMobile("9"),
      totalAmount: metalValue,
      gstAmount: 0,
      amountPaid: metalValue,
      paymentMethod: "cash",
      items: [line],
    }),
  });
  track(tracker, "purchases", purchase.body?.id);
  const lotId = purchase.body?.items?.[0]?.material_lot_id ?? purchase.body?.items?.[0]?.materialLotId;
  assert(purchase.status === 201 && lotId, "material purchase created");

  const lotRes = await api(`/material-stock/${lotId}`, owner.cookie);
  const remaining =
    lotRes.body?.remaining_net_weight ?? lotRes.body?.remainingNetWeight ?? "";
  assert(parseFloat(remaining) === 10, `lot remaining_net_weight = 10 (got ${remaining})`);

  console.log("\n=== API: historical bill weight = qty × weight ===");
  const customer = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Hist Weight"), mobile: e2eMobile("7") }),
  });
  track(tracker, "customers", customer.body?.id);

  const product = await createProductWithStock(owner.cookie, {
      name: e2eName("Hist Ring"),
      category: "rings",
      metalType: "gold",
      purity: "22K",
      weight: "5",
      grossWeight: "5",
      quantity: 5,
      barcode: e2eBarcode("HIST-WT"),
  });
  track(tracker, "products", product.body?.id);

  const saleRate = 125000;
  const saleMetal = saleRate * net * pcs;
  const saleMaking = (saleMetal * 20) / 100;
  const saleTaxable = saleMetal + saleMaking;
  const saleGst = saleTaxable * 0.03;
  const saleTotal = saleTaxable + saleGst;
  const round = (v) => Math.round(v * 100) / 100;

  const sale = await api("/sales", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      customerId: customer.body.id,
      saleDate: new Date().toISOString().split("T")[0],
      totalAmount: round(saleTotal),
      advancePaid: 0,
      paymentMethod: "cash",
      metalRate: saleRate,
      gstAmount: round(saleGst),
      items: [{
        productId: product.body.id,
        pcs,
        netWeight: String(net),
        grossWeight: String(net),
        purity: "22K",
        metalType: "gold",
        makingChargeType: "percentage",
        makingChargeValue: "20",
        metalValue: round(saleMetal),
        makingChargeAmount: round(saleMaking),
        taxableValue: round(saleTaxable),
        gstAmount: round(saleGst),
        lineTotal: round(saleTotal),
      }],
    }),
  });
  track(tracker, "sales", sale.body?.id);
  assert(sale.status === 201, "sale created for historical bill weight");

  const bills = await api("/bills", owner.cookie);
  const histBill = (bills.body ?? []).find(
    (b) => (b.import_source ?? b.importSource) === `sale:${sale.body.id}`,
  );
  assert(!!histBill, "historical bill found for sale");
  const histWeight = parseFloat(histBill.weight ?? histBill.weight ?? "0");
  assert(histWeight === 10, `historical bill weight = 10 (got ${histWeight})`);
} catch (err) {
  failed++;
  console.error("  ✗ API tests failed:", err?.message ?? err);
} finally {
  await cleanupTracked(tracker);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
