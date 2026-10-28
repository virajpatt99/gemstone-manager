/**
 * Exchange replacements for fixed design prices.
 * Run from scripts/: npx tsx ./test-exchange-design-pricing.mjs
 * Uses only http://127.0.0.1:8080 and gemstone_bizref_verify. Does not delete products or sales.
 */
import { PRICING_FIXED_DESIGN_PRICE, PRICING_METAL_PLUS_MAKING } from "../lib/jewellery-items/src/index.ts";
import { roundMoney } from "../artifacts/api-server/src/lib/saleCalculation.ts";
import {
  applyProductPricingToReplacementLine,
  validateReplacementLine,
} from "../artifacts/api-server/src/lib/exchangePricing.ts";
import { buildInvoiceHtml, invoiceFromExchange } from "../artifacts/jewelry-shop/src/lib/gst-invoice.ts";
import {
  api,
  createProductWithStock,
  E2E_PREFIX,
  e2eIdempotencyKey,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
  withDbClient,
} from "./e2e-helpers.mjs";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const fixedProduct = {
  pricingMode: PRICING_FIXED_DESIGN_PRICE,
  designPrice: "7000.00",
  trackingMode: "variant",
  name: "Green",
  variantColor: "Green",
};
const fixedLine = {
  productId: 1,
  metalType: "gold",
  quantity: 1,
  weight: "0.400",
  metalRate: "12500",
  makingChargeType: "fixed",
  makingChargeValue: "999",
  metalValue: 0,
  makingChargeAmount: 0,
  taxableValue: 7000,
  gstAmount: 210,
  lineTotal: 7210,
};
const priced = applyProductPricingToReplacementLine(fixedLine, fixedProduct, 0);
check(
  "fixed_replacement_uses_saved_price",
  priced.error == null
    && priced.line.pricingMode === PRICING_FIXED_DESIGN_PRICE
    && priced.line.designPrice === "7000.00"
    && Number(priced.line.metalValue) === 0
    && Number(priced.line.makingChargeAmount) === 0
    && Number(priced.line.taxableValue) === 7000
    && Number(priced.line.gstAmount) === 210
    && Number(priced.line.lineTotal) === 7210,
  priced.error ?? "",
);

const twoPieces = applyProductPricingToReplacementLine({ ...fixedLine, quantity: 2, taxableValue: 14000, gstAmount: 420, lineTotal: 14420 }, fixedProduct, 0);
check("fixed_replacement_times_quantity", twoPieces.error == null && Number(twoPieces.line.taxableValue) === 14000 && Number(twoPieces.line.gstAmount) === 420);

const odd = applyProductPricingToReplacementLine(
  { ...fixedLine, quantity: 3, taxableValue: 30.03, gstAmount: 0.9, lineTotal: 30.93 },
  { ...fixedProduct, designPrice: "10.01" },
  0,
);
check(
  "fixed_replacement_rounds_gst",
  odd.error == null && Number(odd.line.taxableValue) === 30.03 && Number(odd.line.gstAmount) === 0.9 && Number(odd.line.lineTotal) === 30.93,
  `${odd.line.taxableValue} ${odd.line.gstAmount} ${odd.line.lineTotal} ${odd.error ?? ""}`,
);

const forged = applyProductPricingToReplacementLine(
  { ...fixedLine, metalValue: 5000, makingChargeAmount: 500, taxableValue: 12500, gstAmount: 375, lineTotal: 12875 },
  fixedProduct,
  0,
);
check("forged_metal_and_making_rejected", forged.error != null && forged.error.includes("does not match server calculation"), forged.error ?? "");

const ordinary = applyProductPricingToReplacementLine({
  productId: 2,
  metalType: "gold",
  quantity: 1,
  weight: "1.000",
  metalRate: "12500",
  makingChargeType: "percentage",
  makingChargeValue: "20",
  metalValue: 12500,
  makingChargeAmount: 2500,
  taxableValue: 15000,
  gstAmount: 450,
  lineTotal: 15450,
}, { pricingMode: PRICING_METAL_PLUS_MAKING, designPrice: null, trackingMode: "quantity", name: "Ring" }, 0);
check(
  "ordinary_replacement_keeps_metal_plus_making",
  ordinary.error == null
    && ordinary.line.pricingMode === PRICING_METAL_PLUS_MAKING
    && ordinary.line.designPrice == null
    && Number(ordinary.line.metalValue) === 12500
    && Number(ordinary.line.makingChargeAmount) === 2500
    && Number(ordinary.line.lineTotal) === 15450,
);

const stillMetal = validateReplacementLine({
  metalType: "gold", quantity: 1, weight: "1", metalRate: "12500", makingChargeType: "percentage", makingChargeValue: "20",
  metalValue: 12500, makingChargeAmount: 2500, taxableValue: 15000, gstAmount: 450, lineTotal: 15450,
});
check("ordinary_validator_unchanged", stillMetal == null, stillMetal ?? "");

const untrustedMode = validateReplacementLine({
  ...fixedLine,
  pricingMode: PRICING_FIXED_DESIGN_PRICE,
  designPrice: "1.00",
  metalValue: 0,
  makingChargeAmount: 0,
  taxableValue: 7000,
  gstAmount: 210,
  lineTotal: 7210,
});
check("validator_rejects_price_that_is_not_the_saved_price", untrustedMode != null);

const parent = applyProductPricingToReplacementLine(fixedLine, { ...fixedProduct, trackingMode: "design", name: "Parent" }, 0);
check("design_parent_not_a_replacement", parent.error != null && parent.error.includes("Choose a colour"));

const invoice = invoiceFromExchange({
  id: 1,
  exchangeNumber: "MLJ-EX-00999",
  exchangeDate: "2026-10-27",
  customerName: "Synthetic",
  originalSaleId: 1,
  originalValueUsed: "12978.00",
  replacementValue: "7210.00",
  differenceAmount: "5768.00",
  differenceDirection: "adjustment",
  customerDueAmount: "0.00",
  replacementItems: [{
    productId: 9,
    productName: "Green",
    productBarcode: "MLJ00000009",
    purity: "22K",
    metalType: "gold",
    quantity: 1,
    weight: "0.400",
    metalRate: "12500",
    metalValue: "0.00",
    makingChargeAmount: "0.00",
    taxableValue: "7000.00",
    gstAmount: "210.00",
    lineTotal: "7210.00",
    pricingMode: PRICING_FIXED_DESIGN_PRICE,
    designPrice: "7000.00",
  }],
});
const html = buildInvoiceHtml(invoice);
check(
  "exchange_invoice_shows_design_price",
  invoice.items[0].pricingMode === PRICING_FIXED_DESIGN_PRICE
    && invoice.items[0].designPrice === 7000
    && invoice.items[0].metalValue === 0
    && invoice.items[0].makingChargeAmount === 0
    && html.includes("7,000.00")
    && html.includes("0.00"),
);

function moneyLine(product, weight, metalRate, makingType, makingValue, metal, making, taxable, gst, total) {
  return {
    productId: product.id,
    metalType: "gold",
    quantity: 1,
    weight,
    purity: product.purity ?? "22K",
    description: product.name,
    metalRate: String(metalRate),
    metalValue: metal,
    makingChargeType: makingType,
    makingChargeValue: String(makingValue),
    makingChargeAmount: making,
    taxableValue: taxable,
    gstAmount: gst,
    lineTotal: total,
  };
}

async function sellGold(cookie, customerId, product) {
  const today = new Date().toISOString().slice(0, 10);
  return api("/sales", cookie, {
    method: "POST",
    body: JSON.stringify({
      customerId,
      saleDate: today,
      metalRate: 12500,
      idempotencyKey: e2eIdempotencyKey("exchange-gold"),
      advancePaid: 12978,
      gstAmount: 378,
      totalAmount: 12978,
      items: [{
        productId: product.id,
        pcs: 1,
        netWeight: "1.000",
        grossWeight: "1.000",
        purity: product.purity,
        metalType: "gold",
        makingChargeType: "fixed",
        makingChargeValue: "100",
        metalValue: 12500,
        makingChargeAmount: 100,
        taxableValue: 12600,
        gstAmount: 378,
        lineTotal: 12978,
        description: product.name,
      }],
    }),
  });
}

function exchangeBody(sale, replacementItems, replacementValue) {
  const item = sale.body.items[0];
  return {
    originalSaleId: sale.body.id,
    returnedItems: [{
      originalSaleItemId: item.id,
      productId: item.productId,
      metalType: "gold",
      quantity: 1,
      weight: "1.000",
      exchangeValue: 12978,
      eligibilityConfirmed: true,
    }],
    replacementItems,
    originalValueUsed: 12978,
    replacementValue,
  };
}

async function live() {
  const owner = await loginOwner();
  const historical = await api("/sales/181", owner.cookie);
  const historicalTotal = historical.body?.totalAmount ?? historical.body?.total_amount;
  const historicalItem = historical.body?.items?.[0]?.taxableValue ?? historical.body?.items?.[0]?.taxable_value;

  const workerUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Exchange Worker"), mobile: e2eMobile("8"), pin: "1234", role: "worker" }),
  });
  const worker = workerUser.status === 201
    ? await login(workerUser.body.mobile, "1234")
    : null;
  const managerUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Exchange Manager"), mobile: e2eMobile("9"), pin: "1234", role: "manager" }),
  });
  const manager = managerUser.status === 201
    ? await login(managerUser.body.mobile, "1234")
    : null;

  const gold = await createProductWithStock(owner.cookie, {
    name: e2eName("Exchange gold"),
    category: "rings",
    weight: 1,
    purity: "22K",
    quantity: 5,
    metal_type: "gold",
    making_charge: 100,
    making_charge_type: "fixed",
    tracking_mode: "quantity",
  });
  const ordinary = await createProductWithStock(owner.cookie, {
    name: e2eName("Exchange ordinary"),
    category: "rings",
    weight: 1,
    purity: "22K",
    quantity: 3,
    metal_type: "gold",
    making_charge: 100,
    making_charge_type: "fixed",
    tracking_mode: "quantity",
  });
  const blockedFixed = await api("/products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Blocked fixed design"),
      category: "necklaces",
      weight: 0.5,
      purity: "22K",
      quantity: 0,
      metal_type: "gold",
      tracking_mode: "design",
      pricing_mode: PRICING_FIXED_DESIGN_PRICE,
      design_price: 7000,
      variants: [{ color: "Green", quantity: 1, weight: "0.400" }],
    }),
  });
  check("new_fixed_design_create_blocked", blockedFixed.status === 400, String(blockedFixed.status));

  // Seed a legacy fixed-design catalogue via SQL (API no longer creates new fixed designs).
  const legacySeed = await api("/products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Exchange legacy fixed design"),
      category: "necklaces",
      weight: 0.5,
      purity: "22K",
      quantity: 0,
      metal_type: "gold",
      making_charge: 999,
      making_charge_type: "fixed",
      tracking_mode: "design",
      pricing_mode: PRICING_METAL_PLUS_MAKING,
      variants: [
        { color: "Green", quantity: 4, weight: "0.400" },
        { color: "Maroon", quantity: 1, weight: "1.100" },
      ],
    }),
  });
  const fixed = legacySeed;
  const green = (fixed.body?.variants ?? []).find((row) => row.variantColor === "Green" || row.variant_color === "Green");
  if (fixed.status === 201 && fixed.body?.id) {
    await withDbClient(async (client) => {
      await client.query(
        `UPDATE products
         SET pricing_mode = $1, design_price = $2
         WHERE id = $3 OR parent_product_id = $3`,
        [PRICING_FIXED_DESIGN_PRICE, "7000.00", fixed.body.id],
      );
    });
  }

  const metalDesign = await api("/products", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Exchange metal design"),
      category: "necklaces",
      weight: 0.5,
      purity: "22K",
      quantity: 0,
      metal_type: "gold",
      making_charge: 750,
      making_charge_type: "fixed",
      tracking_mode: "design",
      pricing_mode: PRICING_METAL_PLUS_MAKING,
      variants: [{ color: "Blue", quantity: 3, weight: "0.400" }],
    }),
  });
  const blue = (metalDesign.body?.variants ?? []).find((row) => row.variantColor === "Blue" || row.variant_color === "Blue");

  const customers = await api("/customers", owner.cookie);
  const customerId = Array.isArray(customers.body) ? customers.body[0]?.id : null;
  check(
    "exchange_fixtures_created",
    gold.status === 201 && ordinary.status === 201 && fixed.status === 201 && green?.id && metalDesign.status === 201 && blue?.id && customerId,
    `${gold.status} ${ordinary.status} ${fixed.status} ${metalDesign.status}`,
  );
  if (!green?.id || !blue?.id || !customerId || gold.status !== 201) return;

  const saleOrdinary = await sellGold(owner.cookie, customerId, gold.body);
  const saleFixed = await sellGold(owner.cookie, customerId, gold.body);
  const saleMixed = await sellGold(owner.cookie, customerId, gold.body);
  const saleMetal = await sellGold(owner.cookie, customerId, gold.body);
  const saleBrowser = await sellGold(owner.cookie, customerId, gold.body);
  check("source_sales_created", [saleOrdinary, saleFixed, saleMixed, saleMetal, saleBrowser].every((sale) => sale.status === 201), saleOrdinary.body?.error ?? String(saleOrdinary.status));
  const ordinarySaleBefore = saleOrdinary.body?.items?.[0]?.taxableValue;

  const unsigned = await api("/exchanges", "", { method: "POST", body: JSON.stringify({}) });
  check("signed_out_exchange_rejected", unsigned.status === 401, String(unsigned.status));
  const workerExchange = worker ? await api("/exchanges", worker.cookie, { method: "POST", body: JSON.stringify({}) }) : { status: 0 };
  check("worker_exchange_rejected", workerExchange.status === 403, String(workerExchange.status));

  const forgedExchange = await api("/exchanges", owner.cookie, {
    method: "POST",
    body: JSON.stringify(exchangeBody(saleFixed, [
      moneyLine(green, "0.400", 12500, "fixed", 999, 5000, 500, 12500, 375, 12875),
    ], 12875)),
  });
  const greenDuringReject = await api(`/products/${green.id}`, owner.cookie);
  check("forged_exchange_total_rejected", forgedExchange.status === 400 && String(forgedExchange.body?.error ?? "").includes("does not match"), `${forgedExchange.status} ${forgedExchange.body?.error ?? ""}`);
  check("forged_exchange_does_not_change_stock", Number(greenDuringReject.body?.quantity) === 4, String(greenDuringReject.body?.quantity));

  const ordinaryReplacement = moneyLine(ordinary.body, "1.000", 12500, "percentage", 20, 12500, 2500, 15000, 450, 15450);
  const ordinaryExchange = manager ? await api("/exchanges", manager.cookie, {
    method: "POST",
    body: JSON.stringify(exchangeBody(saleOrdinary, [ordinaryReplacement], 15450)),
  }) : { status: 0, body: null };
  const ordinaryConfirmed = ordinaryExchange.status === 201
    ? await api(`/exchanges/${ordinaryExchange.body.id}/confirm`, manager.cookie, { method: "POST" })
    : ordinaryExchange;
  const ordinarySaved = ordinaryConfirmed.body?.replacementItems?.[0];
  check("ordinary_exchange_confirmed", ordinaryConfirmed.status === 200, `${ordinaryConfirmed.status} ${ordinaryConfirmed.body?.error ?? ""}`);
  check(
    "ordinary_exchange_amounts_unchanged",
    Number(ordinarySaved?.metalValue) === 12500
      && Number(ordinarySaved?.makingChargeAmount) === 2500
      && Number(ordinarySaved?.taxableValue) === 15000
      && Number(ordinarySaved?.gstAmount) === 450
      && Number(ordinarySaved?.lineTotal) === 15450
      && ordinarySaved?.pricingMode === PRICING_METAL_PLUS_MAKING
      && (ordinarySaved?.designPrice == null || ordinarySaved?.designPrice === ""),
    `${ordinarySaved?.metalValue} ${ordinarySaved?.makingChargeAmount} ${ordinarySaved?.pricingMode}`,
  );
  check(
    "ordinary_exchange_customer_pays_difference",
    ordinaryConfirmed.body?.differenceDirection === "customer_due"
      && Number(ordinaryConfirmed.body?.differenceAmount) === 2472
      && Number(ordinaryConfirmed.body?.customerDueAmount) === 2472,
    `${ordinaryConfirmed.body?.differenceDirection} ${ordinaryConfirmed.body?.differenceAmount}`,
  );

  const fixedReplacement = moneyLine(green, "0.400", 12500, "fixed", 999, 0, 0, 7000, 210, 7210);
  const draft = await api("/exchanges", owner.cookie, {
    method: "POST",
    body: JSON.stringify(exchangeBody(saleFixed, [fixedReplacement], 7210)),
  });
  const bumped = await api(`/products/${fixed.body.id}`, owner.cookie, {
    method: "PATCH",
    body: JSON.stringify({ pricing_mode: PRICING_FIXED_DESIGN_PRICE, design_price: 7100 }),
  });
  const staleConfirm = draft.status === 201
    ? await api(`/exchanges/${draft.body.id}/confirm`, owner.cookie, { method: "POST" })
    : draft;
  const greenDuringStale = await api(`/products/${green.id}`, owner.cookie);
  check("price_change_blocks_confirm", staleConfirm.status === 409, `${staleConfirm.status} ${staleConfirm.body?.error ?? ""} ${bumped.status}`);
  check("blocked_confirm_does_not_deduct_stock", Number(greenDuringStale.body?.quantity) === 4, String(greenDuringStale.body?.quantity));
  const restored = await api(`/products/${fixed.body.id}`, owner.cookie, {
    method: "PATCH",
    body: JSON.stringify({ pricing_mode: PRICING_FIXED_DESIGN_PRICE, design_price: 7000 }),
  });
  const fixedConfirmed = await api(`/exchanges/${draft.body.id}/confirm`, owner.cookie, { method: "POST" });
  const fixedSaved = fixedConfirmed.body?.replacementItems?.[0];
  check("fixed_exchange_confirmed_at_saved_price", fixedConfirmed.status === 200 && restored.status === 200, `${fixedConfirmed.status} ${fixedConfirmed.body?.error ?? ""}`);
  check(
    "fixed_exchange_amounts",
    Number(fixedSaved?.metalValue) === 0
      && Number(fixedSaved?.makingChargeAmount) === 0
      && Number(fixedSaved?.taxableValue) === 7000
      && Number(fixedSaved?.gstAmount) === 210
      && Number(fixedSaved?.lineTotal) === 7210
      && fixedSaved?.pricingMode === PRICING_FIXED_DESIGN_PRICE
      && fixedSaved?.designPrice === "7000.00"
      && Number(fixedSaved?.weight) === 0.4
      && fixedSaved?.productId === green.id,
    `${fixedSaved?.taxableValue} ${fixedSaved?.designPrice} ${fixedSaved?.productId}`,
  );
  check(
    "fixed_exchange_credits_the_difference",
    fixedConfirmed.body?.differenceDirection === "adjustment"
      && Number(fixedConfirmed.body?.differenceAmount) === 5768
      && Number(fixedConfirmed.body?.customerDueAmount) === 0
      && Number(fixedConfirmed.body?.originalValueUsed) === 12978
      && Number(fixedConfirmed.body?.replacementValue) === 7210,
    `${fixedConfirmed.body?.differenceDirection} ${fixedConfirmed.body?.differenceAmount}`,
  );
  const fixedInvoice = invoiceFromExchange(fixedConfirmed.body);
  const fixedHtml = buildInvoiceHtml(fixedInvoice);
  check(
    "saved_exchange_invoice_uses_design_price",
    fixedInvoice.items[0]?.designPrice === 7000
      && fixedInvoice.items[0]?.makingChargeAmount === 0
      && fixedInvoice.items[0]?.metalValue === 0
      && fixedHtml.includes("7,000.00"),
  );

  // Metal+making colour exchange (restored design pricing). Making edits do not block
  // confirm the way fixed design_price edits do — only mode/design_price locks do.
  const metalTaxable = 5000 + 750;
  const metalGst = roundMoney(metalTaxable * 0.03);
  const metalTotal = roundMoney(metalTaxable + metalGst);
  const metalReplacement = moneyLine(blue, "0.400", 12500, "fixed", 750, 5000, 750, metalTaxable, metalGst, metalTotal);
  const metalDraft = await api("/exchanges", owner.cookie, {
    method: "POST",
    body: JSON.stringify(exchangeBody(saleMetal, [metalReplacement], metalTotal)),
  });
  await withDbClient(async (client) => {
    await client.query(
      `UPDATE products SET pricing_mode = $1, design_price = $2 WHERE id = $3 OR parent_product_id = $3`,
      [PRICING_FIXED_DESIGN_PRICE, "9999.00", metalDesign.body.id],
    );
  });
  const metalStale = metalDraft.status === 201
    ? await api(`/exchanges/${metalDraft.body.id}/confirm`, owner.cookie, { method: "POST" })
    : metalDraft;
  check("metal_colour_mode_change_blocks_confirm", metalStale.status === 409, `${metalStale.status} ${metalStale.body?.error ?? ""}`);
  await withDbClient(async (client) => {
    await client.query(
      `UPDATE products SET pricing_mode = $1, design_price = NULL WHERE id = $2 OR parent_product_id = $2`,
      [PRICING_METAL_PLUS_MAKING, metalDesign.body.id],
    );
  });
  const metalConfirmed = await api(`/exchanges/${metalDraft.body.id}/confirm`, owner.cookie, { method: "POST" });
  const metalSaved = metalConfirmed.body?.replacementItems?.[0];
  check(
    "metal_colour_exchange_amounts",
    metalConfirmed.status === 200
      && Number(metalSaved?.metalValue) === 5000
      && Number(metalSaved?.makingChargeAmount) === 750
      && Number(metalSaved?.taxableValue) === metalTaxable
      && Number(metalSaved?.gstAmount) === metalGst
      && Number(metalSaved?.lineTotal) === metalTotal
      && (metalSaved?.pricingMode == null || metalSaved?.pricingMode === PRICING_METAL_PLUS_MAKING),
    `${metalConfirmed.status} ${metalSaved?.taxableValue} ${metalSaved?.pricingMode}`,
  );

  const mixed = await api("/exchanges", owner.cookie, {
    method: "POST",
    body: JSON.stringify(exchangeBody(saleMixed, [
      moneyLine(ordinary.body, "1.000", 12500, "percentage", 20, 12500, 2500, 15000, 450, 15450),
      moneyLine({ ...green, purity: "22K" }, "0.400", 12500, "fixed", 999, 0, 0, 7000, 210, 7210),
    ], 22660)),
  });
  const mixedConfirmed = mixed.status === 201
    ? await api(`/exchanges/${mixed.body.id}/confirm`, owner.cookie, { method: "POST" })
    : mixed;
  const mixedLines = mixedConfirmed.body?.replacementItems ?? [];
  const mixedFixed = mixedLines.find((row) => row.productId === green.id);
  const mixedOrdinary = mixedLines.find((row) => row.productId === ordinary.body.id);
  check("mixed_exchange_confirmed", mixedConfirmed.status === 200, `${mixedConfirmed.status} ${mixedConfirmed.body?.error ?? ""}`);
  check(
    "mixed_exchange_keeps_each_mode",
    Number(mixedOrdinary?.lineTotal) === 15450
      && mixedOrdinary?.pricingMode === PRICING_METAL_PLUS_MAKING
      && Number(mixedFixed?.taxableValue) === 7000
      && Number(mixedFixed?.gstAmount) === 210
      && Number(mixedFixed?.lineTotal) === 7210
      && mixedFixed?.pricingMode === PRICING_FIXED_DESIGN_PRICE
      && Number(mixedConfirmed.body?.replacementValue) === 22660
      && mixedConfirmed.body?.differenceDirection === "customer_due"
      && Number(mixedConfirmed.body?.differenceAmount) === 9682,
    `${mixedOrdinary?.lineTotal} ${mixedFixed?.lineTotal} ${mixedConfirmed.body?.differenceAmount}`,
  );

  const goldAfter = await api(`/products/${gold.body.id}`, owner.cookie);
  const ordinaryAfter = await api(`/products/${ordinary.body.id}`, owner.cookie);
  const greenAfter = await api(`/products/${green.id}`, owner.cookie);
  const blueAfter = await api(`/products/${blue.id}`, owner.cookie);
  const saleAfter = await api(`/sales/${saleOrdinary.body.id}`, owner.cookie);
  const historicalAfter = await api("/sales/181", owner.cookie);
  check("returned_gold_stock_restored", Number(goldAfter.body?.quantity) === 4, String(goldAfter.body?.quantity));
  check("ordinary_and_fixed_stock_deducted", Number(ordinaryAfter.body?.quantity) === 1 && Number(greenAfter.body?.quantity) === 2, `${ordinaryAfter.body?.quantity} ${greenAfter.body?.quantity}`);
  check("metal_colour_stock_deducted", Number(blueAfter.body?.quantity) === 2, String(blueAfter.body?.quantity));
  check(
    "source_sale_was_not_repriced",
    Number(saleAfter.body?.items?.[0]?.taxableValue) === Number(ordinarySaleBefore) && Number(saleAfter.body?.totalAmount) === 12978,
    `${saleAfter.body?.items?.[0]?.taxableValue} ${saleAfter.body?.totalAmount}`,
  );
  check(
    "historical_sale_181_unchanged",
    historical.status === 200
      && historicalAfter.body?.totalAmount === historicalTotal
      && (historicalAfter.body?.items?.[0]?.taxableValue ?? historicalAfter.body?.items?.[0]?.taxable_value) === historicalItem
      && historicalAfter.body?.status !== "voided",
    `${historicalTotal} -> ${historicalAfter.body?.totalAmount}`,
  );

  // Use local calendar dates (ISO UTC can lag IST past midnight).
  const localDay = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };
  const movements = await api(`/reports/stock-movements?from=${localDay(-1)}&to=${localDay(0)}&search=${encodeURIComponent(E2E_PREFIX)}`, owner.cookie);
  const rows = movements.body?.rows ?? [];
  const types = rows.map((row) => String(row.movement_type ?? row.movementType ?? ""));
  check(
    "stock_movements_record_return_and_replacement",
    movements.status === 200 && types.includes("exchange_return") && types.includes("exchange_replacement"),
    `${movements.status} types=${types.slice(0, 12).join(",") || "(none)"} rows=${rows.length}`,
  );

  console.log(`BROWSER_SALE_ID ${saleBrowser.body?.id}`);
  console.log(`BROWSER_GOLD_ID ${gold.body.id}`);
  console.log(`BROWSER_GREEN_ID ${green.id}`);
  console.log(`BROWSER_GREEN_BARCODE ${green.barcode ?? greenAfter.body?.barcode ?? ""}`);
  console.log(`BROWSER_GREEN_NAME ${green.name ?? greenAfter.body?.name ?? ""}`);

  if (workerUser.body?.id) await api(`/users/${workerUser.body.id}`, owner.cookie, { method: "DELETE" });
  if (managerUser.body?.id) await api(`/users/${managerUser.body.id}`, owner.cookie, { method: "DELETE" });
}

const liveRequested = process.argv.includes("--live");
if (liveRequested) {
  await live();
}

if (failed) {
  console.error(`\n${failed} exchange design pricing check(s) failed`);
  process.exit(1);
}
console.log("\nAll exchange design pricing checks passed");
