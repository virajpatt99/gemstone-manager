/**
 * Fixed design pricing: calculation, product sync, and one local verify-db sale.
 * Run from scripts/: npx tsx ./test-design-pricing.mjs
 */
import {
  PRICING_FIXED_DESIGN_PRICE,
  PRICING_METAL_PLUS_MAKING,
  productPricingMode,
  resolveDesignPricing,
} from "../lib/jewellery-items/src/index.ts";
import { computeSaleLineItem, roundMoney } from "../artifacts/api-server/src/lib/saleCalculation.ts";
import { validateReplacementLine } from "../artifacts/api-server/src/lib/exchangePricing.ts";
import {
  api,
  e2eIdempotencyKey,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
} from "./e2e-helpers.mjs";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const ordinary = computeSaleLineItem(
  { pcs: 1, netWeight: "0.500", makingChargeType: "fixed", makingChargeValue: "5000", productWeight: "0.500" },
  12500,
);
check("ordinary_metal_plus_making", ordinary.pricingMode === PRICING_METAL_PLUS_MAKING && ordinary.metalValue === 6250 && ordinary.makingChargeAmount === 5000 && ordinary.taxableValue === 11250 && ordinary.gstAmount === 337.5 && ordinary.lineTotal === 11587.5);

const lowRate = computeSaleLineItem(
  { pcs: 2, netWeight: "0.400", grossWeight: "0.450", pricingMode: PRICING_FIXED_DESIGN_PRICE, designPrice: "7000", makingChargeType: "fixed", makingChargeValue: "999", productWeight: "0.400" },
  10000,
);
const highRate = computeSaleLineItem(
  { pcs: 2, netWeight: "1.100", grossWeight: "1.100", pricingMode: PRICING_FIXED_DESIGN_PRICE, designPrice: "7000.00", makingChargeType: "fixed", makingChargeValue: "999", productWeight: "1.100" },
  12500,
);
check("fixed_ignores_metal_rate", lowRate.taxableValue === 14000 && highRate.taxableValue === 14000 && lowRate.lineTotal === highRate.lineTotal);
check("fixed_ignores_weight", lowRate.netWeight === 0.4 && highRate.netWeight === 1.1 && lowRate.taxableValue === highRate.taxableValue);
check("fixed_multiplies_quantity", lowRate.taxableValue === 14000 && lowRate.gstAmount === 420 && lowRate.lineTotal === 14420);
check("fixed_does_not_add_making_or_metal", lowRate.metalValue === 0 && lowRate.makingChargeAmount === 0 && lowRate.designPrice === 7000);
check("missing_design_price_invalid", computeSaleLineItem({ pcs: 1, netWeight: "0.5", pricingMode: PRICING_FIXED_DESIGN_PRICE, designPrice: "" }, 10000).valid === false);
check("default_mode_is_metal", productPricingMode({}) === PRICING_METAL_PLUS_MAKING && productPricingMode({ making_charge: "5000" }) === PRICING_METAL_PLUS_MAKING);

const badPrice = resolveDesignPricing({ trackingMode: "design", modeProvided: true, modeRaw: PRICING_FIXED_DESIGN_PRICE, priceProvided: true, priceRaw: "-5" });
const missingPrice = resolveDesignPricing({ trackingMode: "design", modeProvided: true, modeRaw: PRICING_FIXED_DESIGN_PRICE, priceProvided: false, currentPrice: null });
const labeled = resolveDesignPricing({ trackingMode: "labeled", modeProvided: true, modeRaw: PRICING_FIXED_DESIGN_PRICE, priceProvided: true, priceRaw: "5000" });
const inferred = resolveDesignPricing({ trackingMode: "design", modeProvided: false, priceProvided: true, priceRaw: "5000", currentMode: PRICING_METAL_PLUS_MAKING });
const kept = resolveDesignPricing({ trackingMode: "design", modeProvided: false, priceProvided: false, currentMode: PRICING_METAL_PLUS_MAKING, currentPrice: null });
check("reject_negative_price", badPrice.ok === false);
check("reject_missing_price", missingPrice.ok === false);
check("reject_labeled_product", labeled.ok === false);
check("do_not_infer_price_from_a_bare_amount", inferred.ok === false);
check("existing_design_stays_metal_plus_making", kept.ok === true && kept.pricingMode === PRICING_METAL_PLUS_MAKING && kept.designPrice == null);

const gold = computeSaleLineItem(
  { pcs: 1, netWeight: "1.000", makingChargeType: "fixed", makingChargeValue: "100", productWeight: "1.000" },
  11000,
);
const mixedSubtotal = roundMoney(gold.taxableValue + highRate.taxableValue);
const mixedGst = roundMoney(gold.gstAmount + highRate.gstAmount);
const mixedTotal = roundMoney(gold.lineTotal + highRate.lineTotal);
check("mixed_invoice_totals", gold.taxableValue === 11100 && gold.gstAmount === 333 && mixedSubtotal === 25100 && mixedGst === 753 && mixedTotal === 25853, `${mixedSubtotal} ${mixedGst} ${mixedTotal}`);

const exchangeOk = validateReplacementLine({
  metalType: "gold", quantity: 1, weight: "1", metalRate: "11000", makingChargeType: "fixed", makingChargeValue: "100",
  metalValue: 11000, makingChargeAmount: 100, taxableValue: 11100, gstAmount: 333, lineTotal: 11433,
}, 0);
const exchangeFixedWithoutMode = validateReplacementLine({
  metalType: "gold", quantity: 1, weight: "0.4", metalRate: "11000", makingChargeType: "fixed", makingChargeValue: "0",
  metalValue: 0, makingChargeAmount: 0, taxableValue: 7000, gstAmount: 210, lineTotal: 7210,
}, 0);
const exchangeFixedWithMode = validateReplacementLine({
  metalType: "gold", quantity: 1, weight: "0.4", metalRate: "11000", makingChargeType: "fixed", makingChargeValue: "0",
  metalValue: 0, makingChargeAmount: 0, taxableValue: 7000, gstAmount: 210, lineTotal: 7210,
  pricingMode: PRICING_FIXED_DESIGN_PRICE, designPrice: "7000.00",
}, 0);
check("exchange_metal_line_still_valid", exchangeOk == null, exchangeOk ?? "");
check("exchange_fixed_line_without_mode_rejected", typeof exchangeFixedWithoutMode === "string" && exchangeFixedWithoutMode.includes("taxableValue"), exchangeFixedWithoutMode ?? "");
check("exchange_fixed_line_with_saved_price_accepted", exchangeFixedWithMode == null, exchangeFixedWithMode ?? "");

function linePayload(product, computed, netWeight) {
  return {
    productId: product.id,
    pcs: computed.pcs,
    netWeight,
    grossWeight: netWeight,
    purity: product.purity,
    metalType: "gold",
    makingChargeType: "fixed",
    makingChargeValue: computed.pricingMode === PRICING_FIXED_DESIGN_PRICE ? "0" : "100",
    metalValue: computed.metalValue,
    makingChargeAmount: computed.makingChargeAmount,
    taxableValue: computed.taxableValue,
    gstAmount: computed.gstAmount,
    lineTotal: computed.lineTotal,
    description: product.name,
  };
}

async function live() {
  const owner = await loginOwner();
  const managerUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Design Price Manager"), mobile: e2eMobile("9"), pin: "1234", role: "manager" }),
  });
  const workerUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Design Price Worker"), mobile: e2eMobile("8"), pin: "1234", role: "worker" }),
  });
  const manager = managerUser.status === 201 ? await login(managerUser.body.mobile, "1234") : null;
  const worker = workerUser.status === 201 ? await login(workerUser.body.mobile, "1234") : null;
  check("staff_created", manager?.status === 200 && worker?.status === 200);
  const createdIds = [];
  let saleId = null;
  try {
    const existing = await api("/products/211", owner.cookie);
    check("existing_product_defaults_metal", existing.body?.pricing_mode === PRICING_METAL_PLUS_MAKING && (existing.body?.design_price == null || existing.body?.design_price === ""));
    const huid = await api("/products/85", owner.cookie);
    check("huid_product_unchanged_mode", huid.body?.pricing_mode === PRICING_METAL_PLUS_MAKING && huid.body?.huid === huid.body?.huid && Number(huid.body?.quantity) === Number(huid.body?.quantity));

    const metalDesign = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Metal design"),
        category: "necklaces",
        weight: 0.5,
        purity: "22K",
        quantity: 0,
        metal_type: "gold",
        making_charge: 5000,
        making_charge_type: "fixed",
        tracking_mode: "design",
        variants: [{ color: "Green", quantity: 1, weight: "0.500" }],
      }),
    });
    check("metal_design_created", metalDesign.status === 201, String(metalDesign.status));
    const metalParentId = metalDesign.body?.id;
    const metalChildId = metalDesign.body?.variants?.[0]?.id;
    if (metalParentId) createdIds.push(metalChildId, metalParentId);
    const metalChild = metalChildId ? await api(`/products/${metalChildId}`, owner.cookie) : null;
    check(
      "metal_design_keeps_making_charge",
      metalDesign.body?.pricing_mode === PRICING_METAL_PLUS_MAKING
        && (metalDesign.body?.design_price == null || metalDesign.body?.design_price === "")
        && Number(metalChild?.body?.making_charge) === 5000
        && metalChild?.body?.pricing_mode === PRICING_METAL_PLUS_MAKING,
      `${metalDesign.body?.pricing_mode} ${metalChild?.body?.making_charge}`,
    );

    const workerCreate = worker ? await api("/products", worker.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Worker fixed design"),
        category: "necklaces",
        weight: 0.5,
        purity: "22K",
        quantity: 0,
        metal_type: "gold",
        tracking_mode: "design",
        pricing_mode: PRICING_FIXED_DESIGN_PRICE,
        design_price: 5000,
        variants: [{ color: "Green", quantity: 0, weight: "0.500" }],
      }),
    }) : { status: 0 };
    check("worker_cannot_set_fixed_price", workerCreate.status === 403, String(workerCreate.status));

    const fixed = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Fixed design"),
        category: "necklaces",
        weight: 0.5,
        purity: "22K",
        quantity: 0,
        metal_type: "gold",
        making_charge: 999,
        making_charge_type: "fixed",
        tracking_mode: "design",
        pricing_mode: PRICING_FIXED_DESIGN_PRICE,
        design_price: 6000,
        variants: [
          { color: "Green", quantity: 2, weight: "0.400" },
          { color: "Maroon", quantity: 1, weight: "1.100" },
        ],
      }),
    });
    check("fixed_design_created", fixed.status === 201, `${fixed.status} ${fixed.body?.error ?? ""}`);
    const parentId = fixed.body?.id;
    const colours = fixed.body?.variants ?? [];
    const green = colours.find((row) => row.variantColor === "Green" || row.variant_color === "Green");
    const maroon = colours.find((row) => row.variantColor === "Maroon" || row.variant_color === "Maroon");
    if (parentId) createdIds.push(green?.id, maroon?.id, parentId);
    check(
      "colours_share_price_and_keep_weight",
      fixed.body?.pricing_mode === PRICING_FIXED_DESIGN_PRICE
        && fixed.body?.design_price === "6000.00"
        && green?.designPrice === "6000.00"
        && maroon?.designPrice === "6000.00"
        && String(green?.weight) === "0.400"
        && String(maroon?.weight) === "1.100"
        && Number(green?.makingCharge) === 999,
      `${green?.designPrice} ${green?.weight} ${maroon?.weight} ${green?.makingCharge}`,
    );

    const badPatch = await api(`/products/${parentId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ pricing_mode: PRICING_FIXED_DESIGN_PRICE, design_price: -1 }),
    });
    const afterBad = await api(`/products/${parentId}`, owner.cookie);
    check("invalid_price_rejected", badPatch.status === 400 && afterBad.body?.design_price === "6000.00", `${badPatch.status} ${afterBad.body?.design_price}`);

    const colourOverride = await api(`/products/${green.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ pricing_mode: PRICING_METAL_PLUS_MAKING }),
    });
    const greenAfter = await api(`/products/${green.id}`, owner.cookie);
    check("colour_cannot_override_price", colourOverride.status === 400 && greenAfter.body?.design_price === "6000.00", String(colourOverride.status));

    const quantityProduct = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Quantity gold"),
        category: "rings",
        weight: 1,
        purity: "22K",
        quantity: 2,
        metal_type: "gold",
        making_charge: 100,
        making_charge_type: "fixed",
        tracking_mode: "quantity",
      }),
    });
    check("quantity_product_created", quantityProduct.status === 201, String(quantityProduct.status));
    const quantityId = quantityProduct.body?.id;
    if (quantityId) createdIds.push(quantityId);
    const quantityFixed = await api(`/products/${quantityId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ pricing_mode: PRICING_FIXED_DESIGN_PRICE, design_price: 5000 }),
    });
    const quantityAfter = await api(`/products/${quantityId}`, owner.cookie);
    check("quantity_product_rejects_fixed_price", quantityFixed.status === 400 && quantityAfter.body?.pricing_mode === PRICING_METAL_PLUS_MAKING, String(quantityFixed.status));

    const managerPatch = manager ? await api(`/products/${parentId}`, manager.cookie, {
      method: "PATCH",
      body: JSON.stringify({ pricing_mode: PRICING_METAL_PLUS_MAKING }),
    }) : { status: 0 };
    const workerPatch = worker ? await api(`/products/${parentId}`, worker.cookie, {
      method: "PATCH",
      body: JSON.stringify({ design_price: 1 }),
    }) : { status: 0 };
    const afterRole = await api(`/products/${parentId}`, owner.cookie);
    check("manager_cannot_change_pricing", managerPatch.status === 403 && afterRole.body?.design_price === "6000.00", String(managerPatch.status));
    check("worker_cannot_change_pricing", workerPatch.status === 403 && afterRole.body?.design_price === "6000.00", String(workerPatch.status));

    const greenBarcode = greenAfter.body?.barcode;
    const priceUpdate = await api(`/products/${parentId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ pricing_mode: PRICING_FIXED_DESIGN_PRICE, design_price: 7000 }),
    });
    const syncedGreen = await api(`/products/${green.id}`, owner.cookie);
    const syncedMaroon = await api(`/products/${maroon.id}`, owner.cookie);
    check(
      "parent_price_syncs_without_changing_identity",
      priceUpdate.status === 200
        && syncedGreen.body?.design_price === "7000.00"
        && syncedMaroon.body?.design_price === "7000.00"
        && syncedGreen.body?.barcode === greenBarcode
        && String(syncedGreen.body?.weight) === "0.400"
        && String(syncedMaroon.body?.weight) === "1.100"
        && Number(syncedGreen.body?.quantity) === 2,
      `${priceUpdate.status} ${syncedGreen.body?.design_price} ${syncedGreen.body?.barcode}`,
    );

    const customers = await api("/customers", owner.cookie);
    const customerId = Array.isArray(customers.body) ? customers.body[0]?.id : null;
    check("customer_available", Number.isInteger(customerId), String(customerId));
    const today = new Date().toISOString().slice(0, 10);
    const fixedComputed = computeSaleLineItem({
      pcs: 2, netWeight: "0.400", pricingMode: PRICING_FIXED_DESIGN_PRICE, designPrice: "7000", productWeight: "0.400",
    }, 11000);
    const goldComputed = computeSaleLineItem({
      pcs: 1, netWeight: "1.000", makingChargeType: "fixed", makingChargeValue: "100", productWeight: "1.000",
    }, 11000);
    const forged = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        metalRate: 11000,
        idempotencyKey: e2eIdempotencyKey("forged-design"),
        advancePaid: 0,
        gstAmount: 420,
        totalAmount: 14420,
        items: [{
          ...linePayload(syncedGreen.body, fixedComputed, "0.400"),
          metalValue: 4400,
          makingChargeAmount: 999,
          taxableValue: 19399,
          gstAmount: 581.97,
          lineTotal: 19980.97,
        }],
      }),
    });
    const qtyDuringReject = await api(`/products/${green.id}`, owner.cookie);
    check("forged_total_rejected", forged.status === 400, `${forged.status} ${forged.body?.error ?? ""}`);
    check("forged_request_does_not_change_stock", Number(qtyDuringReject.body?.quantity) === 2, String(qtyDuringReject.body?.quantity));

    const sale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        metalRate: 11000,
        idempotencyKey: e2eIdempotencyKey("mixed-design"),
        advancePaid: 0,
        gstAmount: roundMoney(goldComputed.gstAmount + fixedComputed.gstAmount),
        totalAmount: roundMoney(goldComputed.lineTotal + fixedComputed.lineTotal),
        items: [
          linePayload({ ...quantityAfter.body, purity: "22K" }, goldComputed, "1.000"),
          linePayload(syncedGreen.body, fixedComputed, "0.400"),
        ],
      }),
    });
    saleId = sale.body?.id;
    const savedFixed = (sale.body?.items ?? []).find((row) => row.productId === green.id);
    const savedGold = (sale.body?.items ?? []).find((row) => row.productId === quantityId);
    check("mixed_sale_saved", sale.status === 201, `${sale.status} ${sale.body?.error ?? ""}`);
    check(
      "saved_fixed_line",
      savedFixed
        && Number(savedFixed.metalValue) === 0
        && Number(savedFixed.makingChargeAmount) === 0
        && Number(savedFixed.taxableValue) === 14000
        && Number(savedFixed.gstAmount) === 420
        && Number(savedFixed.lineTotal) === 14420
        && savedFixed.pricingMode === PRICING_FIXED_DESIGN_PRICE
        && savedFixed.designPrice === "7000.00"
        && String(savedFixed.netWeight) === "0.400"
        && savedFixed.variantColor === "Green",
      `${savedFixed?.taxableValue} ${savedFixed?.pricingMode} ${savedFixed?.designPrice}`,
    );
    check(
      "saved_gold_line",
      savedGold && Number(savedGold.metalValue) === 11000 && Number(savedGold.makingChargeAmount) === 100 && Number(savedGold.taxableValue) === 11100,
      `${savedGold?.metalValue} ${savedGold?.taxableValue}`,
    );
    check(
      "saved_invoice_totals",
      Number(sale.body?.totalAmount) === 25853 && Number(sale.body?.gstAmount ?? sale.body?.gst_amount) === 753,
      `${sale.body?.totalAmount} ${sale.body?.gstAmount ?? sale.body?.gst_amount}`,
    );
    const afterSaleGreen = await api(`/products/${green.id}`, owner.cookie);
    const afterSaleGold = await api(`/products/${quantityId}`, owner.cookie);
    check("stock_deducted", Number(afterSaleGreen.body?.quantity) === 0 && Number(afterSaleGold.body?.quantity) === 1, `${afterSaleGreen.body?.quantity} ${afterSaleGold.body?.quantity}`);

    const anon = await fetch("http://127.0.0.1:8080/api/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId, saleDate: today, metalRate: 1, idempotencyKey: "anon", items: [] }),
    });
    check("sale_requires_auth", anon.status === 401, String(anon.status));

    const voided = await api(`/sales/${saleId}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "Design price probe" }),
    });
    const afterVoid = await api(`/sales/${saleId}`, owner.cookie);
    const restoredGreen = await api(`/products/${green.id}`, owner.cookie);
    const restoredGold = await api(`/products/${quantityId}`, owner.cookie);
    const voidedLine = (afterVoid.body?.items ?? []).find((row) => row.productId === green.id);
    check("sale_voided", voided.status === 200 && afterVoid.body?.status === "voided", `${voided.status} ${afterVoid.body?.status}`);
    check("void_keeps_saved_price", Number(voidedLine?.taxableValue) === 14000 && voidedLine?.designPrice === "7000.00");
    check("stock_restored", Number(restoredGreen.body?.quantity) === 2 && Number(restoredGold.body?.quantity) === 2, `${restoredGreen.body?.quantity} ${restoredGold.body?.quantity}`);
  } finally {
    for (const id of createdIds) {
      if (!id || id === saleId) continue;
      const removed = await api(`/products/${id}`, owner.cookie, { method: "DELETE" });
      if (removed.status !== 200) console.log(`KEEP product ${id} HTTP ${removed.status}`);
    }
    for (const user of [workerUser, managerUser]) {
      if (user.body?.id) await api(`/users/${user.body.id}`, owner.cookie, { method: "DELETE" });
    }
  }
}

try {
  await live();
} catch (err) {
  console.error("LIVE_ERROR", err instanceof Error ? err.message : "failed");
  failed += 1;
}

if (failed) {
  console.error(`DESIGN_PRICING_FAIL ${failed}`);
  process.exit(1);
}
console.log("DESIGN_PRICING_PASS");
