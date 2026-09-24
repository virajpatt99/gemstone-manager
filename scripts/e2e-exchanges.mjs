/**
 * E2E: Exchange foundation (disposable records only).
 */
import { api, cleanupTracked, createTracker, e2eBarcode, e2eMobile, e2eName, login, loginOwner, makeExpect, track, createProductWithStock } from "./e2e-helpers.mjs";

const rate = 125000;
const today = new Date().toISOString().split("T")[0];
const round = (v) => Math.round(v * 100) / 100;

function computeLine(netWeight, mcPct = 20) {
  const net = parseFloat(netWeight);
  const metalValue = rate * net;
  const making = (metalValue * mcPct) / 100;
  const taxable = metalValue + making;
  const gst = taxable * 0.03;
  const lineTotal = taxable + gst;
  return {
    metalValue: round(metalValue),
    makingChargeAmount: round(making),
    taxableValue: round(taxable),
    gstAmount: round(gst),
    lineTotal: round(lineTotal),
  };
}

function productMetalType(product) {
  return product.metal_type === "silver" || product.metalType === "silver" ? "silver" : "gold";
}

function buildSaleItem(productId, name, netWeight, metalType = "gold") {
  const c = computeLine(netWeight);
  return {
    productId,
    pcs: 1,
    netWeight,
    grossWeight: netWeight,
    purity: "22K",
    metalType,
    makingChargeType: "percentage",
    makingChargeValue: "20",
    description: name,
    ...c,
  };
}

function buildManualMetalLine(productId, name, netWeight, customMetalValue, mcPct = 20, metalType = "gold") {
  const making = round((customMetalValue * mcPct) / 100);
  const taxable = round(customMetalValue + making);
  const gst = round(taxable * 0.03);
  const lineTotal = round(taxable + gst);
  return {
    productId,
    metalType,
    quantity: 1,
    weight: netWeight,
    purity: metalType === "silver" ? "925" : "22K",
    description: name,
    metalRate: String(rate),
    metalValue: String(customMetalValue),
    makingChargeType: "percentage",
    makingChargeValue: String(mcPct),
    makingChargeAmount: String(making),
    taxableValue: String(taxable),
    gstAmount: String(gst),
    lineTotal: String(lineTotal),
  };
}

function buildReplacement(productId, name, netWeight, targetLineTotal, metalType = "gold", mcPct = 20) {
  if (targetLineTotal == null) {
    const c = computeLine(netWeight, mcPct);
    return {
      productId,
      metalType,
      quantity: 1,
      weight: netWeight,
      purity: metalType === "silver" ? "925" : "22K",
      description: name,
      metalRate: String(rate),
      metalValue: String(c.metalValue),
      makingChargeType: "percentage",
      makingChargeValue: String(mcPct),
      makingChargeAmount: String(c.makingChargeAmount),
      taxableValue: String(c.taxableValue),
      gstAmount: String(c.gstAmount),
      lineTotal: String(c.lineTotal),
    };
  }
  const lineTotal = round(targetLineTotal);
  const taxable = round(lineTotal / 1.03);
  const gst = round(lineTotal - taxable);
  const metalValue = round(taxable / (1 + mcPct / 100));
  const making = round(taxable - metalValue);
  return {
    productId,
    metalType,
    quantity: 1,
    weight: netWeight,
    purity: metalType === "silver" ? "925" : "22K",
    description: name,
    metalRate: String(rate),
    metalValue: String(metalValue),
    makingChargeType: "percentage",
    makingChargeValue: String(mcPct),
    makingChargeAmount: String(making),
    taxableValue: String(taxable),
    gstAmount: String(gst),
    lineTotal: String(lineTotal),
  };
}

function buildReturned(saleItem, exchangeValue) {
  return {
    originalSaleItemId: saleItem.id || null,
    productId: saleItem.productId,
    metalType: saleItem.metalType === "silver" ? "silver" : "gold",
    quantity: parseInt(String(saleItem.pcs)) || 1,
    weight: String(saleItem.netWeight ?? "0.15"),
    exchangeValue,
    eligibilityConfirmed: true,
  };
}

async function createSale(owner, customerId, product, saleDate = today) {
  const item = buildSaleItem(product.id, product.name, String(product.weight ?? "0.15"), productMetalType(product));
  const sale = await api("/sales", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      customerId,
      saleDate,
      totalAmount: item.lineTotal,
      advancePaid: item.lineTotal,
      paymentMethod: "cash",
      metalRate: rate,
      gstAmount: item.gstAmount,
      items: [item],
    }),
  });
  return { sale, item };
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  const mgrMobile = e2eMobile("9");
  const wrkMobile = e2eMobile("8");
  const mgr = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Ex Manager"), mobile: mgrMobile, pin: "1234", role: "manager" }),
  });
  track(tracker, "users", mgr.body?.id);
  const mgrSession = await login(mgrMobile, "1234");

  const wrk = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Ex Worker"), mobile: wrkMobile, pin: "1234", role: "worker" }),
  });
  track(tracker, "users", wrk.body?.id);
  const wrkSession = await login(wrkMobile, "1234");

  try {
    const customer = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Ex Customer"), mobile: e2eMobile("6") }),
    });
    track(tracker, "customers", customer.body?.id);
    const customerId = customer.body?.id;

    const mkProduct = async (suffix, metalType = "gold", qty = 2) => {
      const p = await createProductWithStock(owner.cookie, {
          name: e2eName(`Ex ${suffix}`),
          category: "rings",
          metal_type: metalType,
          purity: metalType === "silver" ? "925" : "22K",
          weight: "0.15",
          grossWeight: "0.16",
          quantity: qty,
          barcode: e2eBarcode(`ex-${suffix}`),
      });
      track(tracker, "products", p.body?.id);
      return p.body;
    };

    const soldProduct = await mkProduct("sold-a", "gold", 2);
    const replProduct = await mkProduct("repl-a", "gold", 2);
    const searchProduct = await mkProduct("search-target", "gold", 5);
    const silverSold = await mkProduct("sold-silver", "silver", 2);
    const silverRepl = await mkProduct("repl-silver", "silver", 2);

    const { sale: saleRes, item: saleItem } = await createSale(owner, customerId, soldProduct);
    track(tracker, "sales", saleRes.body?.id);
    const saleId = saleRes.body?.id;
    const originalSaleSnapshot = await api(`/sales/${saleId}`, owner.cookie);

    const elig = await api(`/sales/${saleId}/exchange-eligibility`, owner.cookie);
    const returnedItem = elig.body?.items?.[0];
    const originalValue = returnedItem?.suggestedExchangeValue ?? saleItem.lineTotal;
    const replacement = buildReplacement(replProduct.id, replProduct.name, "0.15", undefined, "gold");

    const draft = await api("/exchanges", mgrSession.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: saleId,
        exchangeDate: today,
        originalValueUsed: originalValue,
        replacementValue: parseFloat(replacement.lineTotal),
        returnedItems: [buildReturned(returnedItem, originalValue)],
        replacementItems: [replacement],
      }),
    });
    track(tracker, "exchanges", draft.body?.id);

    const confirmed = await api(`/exchanges/${draft.body?.id}/confirm`, mgrSession.cookie, { method: "POST" });
    const afterSale = await api(`/sales/${saleId}`, owner.cookie);
    const returnedProd = await api(`/products/${soldProduct.id}`, owner.cookie);
    const replProd = await api(`/products/${replProduct.id}`, owner.cookie);

    expect(
      "valid_exchange_within_7_days",
      draft.status === 201 &&
        confirmed.status === 200 &&
        /^MLJ-EX-\d{5}$/.test(confirmed.body?.exchangeNumber ?? ""),
      `draft=${draft.status} confirm=${confirmed.status} num=${confirmed.body?.exchangeNumber}`,
    );
    expect(
      "original_sale_unchanged",
      afterSale.body?.totalAmount === originalSaleSnapshot.body?.totalAmount &&
        afterSale.body?.advancePaid === originalSaleSnapshot.body?.advancePaid,
      "",
    );
    expect(
      "returned_inventory_increased",
      returnedProd.body?.quantity === 2,
      `qty=${returnedProd.body?.quantity}`,
    );
    expect(
      "replacement_stock_decreased",
      replProd.body?.quantity === 1,
      `qty=${replProd.body?.quantity}`,
    );

    const outsideDate = new Date();
    outsideDate.setDate(outsideDate.getDate() - 10);
    const oldDate = outsideDate.toISOString().split("T")[0];
    const oldProd = await mkProduct("old-sale", "gold", 1);
    const { sale: oldSaleRes } = await createSale(owner, customerId, oldProd, oldDate);
    track(tracker, "sales", oldSaleRes.body?.id);
    const oldElig = await api(`/sales/${oldSaleRes.body.id}/exchange-eligibility`, owner.cookie);
    const oldReturned = buildReturned(oldElig.body.items[0], oldElig.body.items[0].suggestedExchangeValue);
    const outside = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: oldSaleRes.body.id,
        exchangeDate: today,
        returnedItems: [oldReturned],
        replacementItems: [replacement],
      }),
    });
    expect("outside_7_days_rejected", outside.status === 400, outside.body?.error ?? `HTTP ${outside.status}`);

    const secondDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: saleId,
        exchangeDate: today,
        returnedItems: [buildReturned(returnedItem, originalValue)],
        replacementItems: [replacement],
      }),
    });
    track(tracker, "exchanges", secondDraft.body?.id);
    const secondConfirm = await api(`/exchanges/${secondDraft.body?.id}/confirm`, owner.cookie, { method: "POST" });
    expect(
      "second_exchange_rejected",
      secondConfirm.status === 400 || secondConfirm.status === 409,
      secondConfirm.body?.error ?? "",
    );

    const ownerExceptionDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: saleId,
        exchangeDate: today,
        ownerExceptionUsed: true,
        returnedItems: [buildReturned(returnedItem, originalValue)],
        replacementItems: [replacement],
      }),
    });
    track(tracker, "exchanges", ownerExceptionDraft.body?.id);
    const ownerExceptionConfirm = await api(`/exchanges/${ownerExceptionDraft.body?.id}/confirm`, owner.cookie, { method: "POST" });
    expect("owner_exception_allowed", ownerExceptionConfirm.status === 200, ownerExceptionConfirm.body?.error ?? "");

    const noElig = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: saleId,
        exchangeDate: today,
        returnedItems: [{ ...buildReturned(returnedItem, originalValue), eligibilityConfirmed: false }],
        replacementItems: [replacement],
      }),
    });
    expect("eligibility_required", noElig.status === 400, noElig.body?.error ?? "");

    const goldSilver = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: saleId,
        exchangeDate: today,
        returnedItems: [buildReturned(returnedItem, originalValue)],
        replacementItems: [buildReplacement(silverRepl.id, silverRepl.name, "0.15", undefined, "silver")],
      }),
    });
    expect("gold_to_silver_rejected", goldSilver.status === 400, goldSilver.body?.error ?? "");

    const { sale: silverSale } = await createSale(owner, customerId, silverSold);
    track(tracker, "sales", silverSale.body?.id);
    expect("silver_sale_created", silverSale.status === 201, silverSale.body?.error ?? `HTTP ${silverSale.status}`);
    const silverElig = await api(`/sales/${silverSale.body.id}/exchange-eligibility`, owner.cookie);
    const silverOk = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: silverSale.body.id,
        exchangeDate: today,
        returnedItems: [buildReturned(silverElig.body.items[0], silverElig.body.items[0].suggestedExchangeValue)],
        replacementItems: [buildReplacement(silverRepl.id, silverRepl.name, "0.15", undefined, "silver")],
      }),
    });
    track(tracker, "exchanges", silverOk.body?.id);
    expect("silver_exchange_draft", silverOk.status === 201, silverOk.body?.error ?? `HTTP ${silverOk.status}`);
    const silverConfirm = await api(`/exchanges/${silverOk.body.id}/confirm`, owner.cookie, { method: "POST" });
    expect("silver_to_silver_accepted", silverConfirm.status === 200, silverConfirm.body?.error ?? `HTTP ${silverConfirm.status}`);

    const higherValue = buildReplacement(replProduct.id, replProduct.name, "0.15", originalValue + 5000);
    const higherDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: saleId,
        exchangeDate: today,
        ownerExceptionUsed: true,
        originalValueUsed: originalValue,
        replacementValue: parseFloat(higherValue.lineTotal),
        returnedItems: [buildReturned(returnedItem, originalValue)],
        replacementItems: [higherValue],
      }),
    });
    expect(
      "higher_replacement_customer_due",
      higherDraft.body?.differenceDirection === "customer_due" &&
        parseFloat(higherDraft.body?.customerDueAmount) > 0,
      higherDraft.body?.differenceDirection ?? "",
    );

    const lowerValue = buildReplacement(replProduct.id, replProduct.name, "0.15", Math.max(1, originalValue - 3000));
    const lowerDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: saleId,
        exchangeDate: today,
        ownerExceptionUsed: true,
        originalValueUsed: originalValue,
        replacementValue: parseFloat(lowerValue.lineTotal),
        returnedItems: [buildReturned(returnedItem, originalValue)],
        replacementItems: [lowerValue],
      }),
    });
    expect(
      "lower_replacement_adjustment_no_refund",
      lowerDraft.body?.differenceDirection === "adjustment" &&
        parseFloat(lowerDraft.body?.customerDueAmount) === 0,
      lowerDraft.body?.differenceDirection ?? "",
    );

    const workerBlocked = await api("/exchanges", wrkSession.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: saleId,
        exchangeDate: today,
        ownerExceptionUsed: true,
        returnedItems: [buildReturned(returnedItem, originalValue)],
        replacementItems: [replacement],
      }),
    });
    expect("worker_blocked", workerBlocked.status === 403, `HTTP ${workerBlocked.status}`);

    const rollbackProd = await mkProduct("rollback", "gold", 0);
    const { sale: rbSale } = await createSale(owner, customerId, await mkProduct("rollback-src", "gold", 1));
    track(tracker, "sales", rbSale.body?.id);
    const rbElig = await api(`/sales/${rbSale.body.id}/exchange-eligibility`, owner.cookie);
    const rbDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: rbSale.body.id,
        exchangeDate: today,
        returnedItems: [buildReturned(rbElig.body.items[0], rbElig.body.items[0].suggestedExchangeValue)],
        replacementItems: [buildReplacement(rollbackProd.id, rollbackProd.name, "0.15")],
      }),
    });
    track(tracker, "exchanges", rbDraft.body?.id);
    const rbConfirm = await api(`/exchanges/${rbDraft.body?.id}/confirm`, owner.cookie, { method: "POST" });
    const rbEx = await api(`/exchanges/${rbDraft.body?.id}`, owner.cookie);
    expect(
      "rollback_on_failure",
      rbConfirm.status === 400 && rbEx.body?.status === "draft",
      rbConfirm.body?.error ?? "",
    );

    const nums = [confirmed.body?.exchangeNumber, ownerExceptionConfirm.body?.exchangeNumber, silverConfirm.body?.exchangeNumber].filter(Boolean);
    expect("unique_exchange_numbers", new Set(nums).size === nums.length, nums.join(","));

    const invalidSale = await api("/sales/0/exchange-eligibility", owner.cookie);
    expect(
      "invalid_sale_id_rejected",
      invalidSale.status === 400 && /invalid sale id/i.test(invalidSale.body?.error ?? ""),
      invalidSale.body?.error ?? `HTTP ${invalidSale.status}`,
    );
    const missingSale = await api("/sales/999999999/exchange-eligibility", owner.cookie);
    expect(
      "sale_not_found_rejected",
      missingSale.status === 404 && /sale not found/i.test(missingSale.body?.error ?? ""),
      missingSale.body?.error ?? `HTTP ${missingSale.status}`,
    );

    const searchName = await api(
      `/exchange-products/search?q=${encodeURIComponent(searchProduct.name)}&metalType=gold`,
      owner.cookie,
    );
    expect(
      "product_search_by_name",
      searchName.status === 200 &&
        Array.isArray(searchName.body) &&
        searchName.body.some((p) => p.id === searchProduct.id),
      `count=${searchName.body?.length ?? 0}`,
    );

    const searchBarcode = await api(
      `/exchange-products/search?q=${encodeURIComponent(searchProduct.barcode)}&metalType=gold`,
      owner.cookie,
    );
    expect(
      "product_search_by_barcode",
      searchBarcode.status === 200 && searchBarcode.body?.some((p) => p.id === searchProduct.id),
      "",
    );

    const outOfStock = await mkProduct("oos", "gold", 0);
    const searchOos = await api(
      `/exchange-products/search?q=${encodeURIComponent(outOfStock.barcode)}&metalType=gold`,
      owner.cookie,
    );
    expect(
      "product_search_excludes_out_of_stock",
      searchOos.status === 200 && !searchOos.body?.some((p) => p.id === outOfStock.id),
      "",
    );

    const dupConfirm = await api(`/exchanges/${confirmed.body?.id}/confirm`, mgrSession.cookie, { method: "POST" });
    expect(
      "duplicate_confirm_rejected",
      dupConfirm.status === 400 && /already confirmed/i.test(dupConfirm.body?.error ?? ""),
      dupConfirm.body?.error ?? "",
    );

    const exactOriginal = 23175;
    const exactReplacement = 28175;
    const exactDiff = 5000;
    const exactProd = await mkProduct("exact-val", "gold", 3);
    const { sale: exactSale, item: exactItem } = await createSale(owner, customerId, exactProd);
    track(tracker, "sales", exactSale.body?.id);
    const exactElig = await api(`/sales/${exactSale.body.id}/exchange-eligibility`, owner.cookie);
    const exactReturned = buildReturned(exactElig.body.items[0], exactOriginal);
    const exactRepl = buildReplacement(exactProd.id, exactProd.name, "0.15", exactReplacement, "gold");
    const exactDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: exactSale.body.id,
        originalValueUsed: exactOriginal,
        replacementValue: exactReplacement,
        returnedItems: [exactReturned],
        replacementItems: [exactRepl],
        ownerExceptionUsed: true,
      }),
    });
    track(tracker, "exchanges", exactDraft.body?.id);
    expect(
      "exact_higher_value_5000_customer_due",
      exactDraft.status === 201 &&
        exactDraft.body?.differenceDirection === "customer_due" &&
        round(parseFloat(exactDraft.body?.customerDueAmount ?? 0)) === exactDiff &&
        round(parseFloat(exactDraft.body?.originalValueUsed ?? 0)) === exactOriginal &&
        round(parseFloat(exactDraft.body?.replacementValue ?? 0)) === exactReplacement,
      `dir=${exactDraft.body?.differenceDirection} due=${exactDraft.body?.customerDueAmount}`,
    );

    const multiReplA = await mkProduct("multi-a", "gold", 2);
    const multiReplB = await mkProduct("multi-b", "gold", 2);
    const { sale: multiSale } = await createSale(owner, customerId, await mkProduct("multi-src", "gold", 1));
    track(tracker, "sales", multiSale.body?.id);
    const multiElig = await api(`/sales/${multiSale.body.id}/exchange-eligibility`, owner.cookie);
    const multiOrig = multiElig.body.items[0].suggestedExchangeValue;
    const lineA = buildReplacement(multiReplA.id, multiReplA.name, String(multiReplA.weight ?? "0.15"));
    const lineB = buildReplacement(multiReplB.id, multiReplB.name, String(multiReplB.weight ?? "0.15"));
    const multiTotal = round(parseFloat(lineA.lineTotal) + parseFloat(lineB.lineTotal));
    const multiDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: multiSale.body.id,
        originalValueUsed: multiOrig,
        replacementValue: multiTotal,
        returnedItems: [buildReturned(multiElig.body.items[0], multiOrig)],
        replacementItems: [lineA, lineB],
      }),
    });
    track(tracker, "exchanges", multiDraft.body?.id);
    const multiConfirm = await api(`/exchanges/${multiDraft.body?.id}/confirm`, owner.cookie, { method: "POST" });
    const multiAAfter = await api(`/products/${multiReplA.id}`, owner.cookie);
    const multiBAfter = await api(`/products/${multiReplB.id}`, owner.cookie);
    expect(
      "multiple_replacement_items",
      multiDraft.status === 201 &&
        multiConfirm.status === 200 &&
        (multiDraft.body?.replacementItems?.length ?? 0) === 2 &&
        multiAAfter.body?.quantity === 1 &&
        multiBAfter.body?.quantity === 1,
      `items=${multiDraft.body?.replacementItems?.length} qtyA=${multiAAfter.body?.quantity}`,
    );

    const mcProd = await mkProduct("mc-pct", "gold", 2);
    const mcLine = buildReplacement(mcProd.id, mcProd.name, "0.15", undefined, "gold", 15);
    const { sale: mcSale } = await createSale(owner, customerId, await mkProduct("mc-src", "gold", 1));
    track(tracker, "sales", mcSale.body?.id);
    const mcElig = await api(`/sales/${mcSale.body.id}/exchange-eligibility`, owner.cookie);
    const mcOrig = mcElig.body.items[0].suggestedExchangeValue;
    const mcDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: mcSale.body.id,
        originalValueUsed: mcOrig,
        replacementValue: parseFloat(mcLine.lineTotal),
        returnedItems: [buildReturned(mcElig.body.items[0], mcOrig)],
        replacementItems: [mcLine],
      }),
    });
    track(tracker, "exchanges", mcDraft.body?.id);
    expect(
      "valid_manual_making_charge_percent",
      mcDraft.status === 201 &&
        mcLine.makingChargeValue === "15" &&
        mcDraft.body?.replacementItems?.[0]?.makingChargeValue === "15",
      mcDraft.body?.error ?? `HTTP ${mcDraft.status}`,
    );

    const draftStockProd = await mkProduct("draft-stock", "gold", 4);
    const { sale: draftSale } = await createSale(owner, customerId, await mkProduct("draft-src", "gold", 1));
    track(tracker, "sales", draftSale.body?.id);
    const draftElig = await api(`/sales/${draftSale.body.id}/exchange-eligibility`, owner.cookie);
    const beforeDraftQty = (await api(`/products/${draftStockProd.id}`, owner.cookie)).body?.quantity;
    const inventoryDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: draftSale.body.id,
        returnedItems: [buildReturned(draftElig.body.items[0], draftElig.body.items[0].suggestedExchangeValue)],
        replacementItems: [buildReplacement(draftStockProd.id, draftStockProd.name, "0.15")],
      }),
    });
    track(tracker, "exchanges", inventoryDraft.body?.id);
    const afterDraftQty = (await api(`/products/${draftStockProd.id}`, owner.cookie)).body?.quantity;
    expect(
      "draft_does_not_change_inventory",
      inventoryDraft.status === 201 && beforeDraftQty === afterDraftQty && inventoryDraft.body?.status === "draft",
      `before=${beforeDraftQty} after=${afterDraftQty}`,
    );

    const custAccount = await api(`/customers/${customerId}/create-account`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ pin: "5678" }),
    });
    track(tracker, "users", custAccount.body?.userId);
    const custSession = await login(customer.body?.mobile, "5678");
    const custList = await api("/exchanges", custSession.cookie);
    const custDraftBlocked = await api(`/exchanges/${inventoryDraft.body?.id}`, custSession.cookie);
    const custConfirmedOk = await api(`/exchanges/${confirmed.body?.id}`, custSession.cookie);
    expect(
      "customer_sees_confirmed_exchanges_only",
      custList.status === 200 &&
        custList.body?.every((e) => e.status === "confirmed") &&
        custDraftBlocked.status === 403 &&
        custConfirmedOk.status === 200,
      `list=${custList.body?.length} draft=${custDraftBlocked.status}`,
    );

    const otherCustomer = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Ex Other"), mobile: e2eMobile("5") }),
    });
    track(tracker, "customers", otherCustomer.body?.id);
    const otherAccount = await api(`/customers/${otherCustomer.body?.id}/create-account`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ pin: "5678" }),
    });
    track(tracker, "users", otherAccount.body?.userId);
    const otherSession = await login(otherCustomer.body?.mobile, "5678");
    const otherView = await api(`/exchanges/${confirmed.body?.id}`, otherSession.cookie);
    expect("customer_isolation", otherView.status === 403, `HTTP ${otherView.status}`);

    const silverPurity = silverConfirm.body?.replacementItems?.[0]?.purity ?? "";
    expect(
      "silver_purity_not_gold_karat",
      silverPurity === "925" || silverPurity === "999" || /^\d{3,4}$/.test(String(silverPurity)),
      `purity=${silverPurity}`,
    );

    const valProd = await mkProduct("val-repl", "gold", 2);
    const { sale: valSale } = await createSale(owner, customerId, await mkProduct("val-src", "gold", 1));
    track(tracker, "sales", valSale.body?.id);
    const valElig = await api(`/sales/${valSale.body.id}/exchange-eligibility`, owner.cookie);
    const valOrig = valElig.body.items[0].suggestedExchangeValue;
    const valBeforeSale = await api(`/sales/${valSale.body.id}`, owner.cookie);
    const manualLine = buildManualMetalLine(valProd.id, valProd.name, "0.15", 20000, 18);
    const manualDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: valSale.body.id,
        originalValueUsed: valOrig,
        replacementValue: parseFloat(manualLine.lineTotal),
        returnedItems: [buildReturned(valElig.body.items[0], valOrig)],
        replacementItems: [manualLine],
      }),
    });
    track(tracker, "exchanges", manualDraft.body?.id);
    const valAfterSale = await api(`/sales/${valSale.body.id}`, owner.cookie);
    expect(
      "valid_manual_pricing_override",
      manualDraft.status === 201 &&
        parseFloat(manualDraft.body?.replacementItems?.[0]?.metalValue) === 20000 &&
        valBeforeSale.body?.totalAmount === valAfterSale.body?.totalAmount,
      manualDraft.body?.error ?? "",
    );

    const tamperedLine = { ...buildReplacement(valProd.id, valProd.name, "0.15"), lineTotal: "99999.99" };
    const tamperedLineReq = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: valSale.body.id,
        returnedItems: [buildReturned(valElig.body.items[0], valOrig)],
        replacementItems: [tamperedLine],
        ownerExceptionUsed: true,
      }),
    });
    expect(
      "tampered_line_total_rejected",
      tamperedLineReq.status === 400 && /lineTotal|taxable|GST/i.test(tamperedLineReq.body?.error ?? ""),
      tamperedLineReq.body?.error ?? "",
    );

    const goodLine = buildReplacement(valProd.id, valProd.name, "0.15");
    const tamperedTotalReq = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: valSale.body.id,
        replacementValue: 1,
        returnedItems: [buildReturned(valElig.body.items[0], valOrig)],
        replacementItems: [goodLine],
        ownerExceptionUsed: true,
      }),
    });
    expect(
      "tampered_replacement_total_rejected",
      tamperedTotalReq.status === 400 && /replacementValue/i.test(tamperedTotalReq.body?.error ?? ""),
      tamperedTotalReq.body?.error ?? "",
    );

    const negativeLine = { ...goodLine, metalValue: "-100" };
    const { sale: weightSale } = await createSale(owner, customerId, await mkProduct("weight-val", "gold", 1));
    track(tracker, "sales", weightSale.body?.id);
    const weightElig = await api(`/sales/${weightSale.body.id}/exchange-eligibility`, owner.cookie);
    const weightOrig = weightElig.body.items[0].suggestedExchangeValue;
    const weightReplProd = await mkProduct("weight-repl", "gold", 2);
    const badReturned = { ...buildReturned(weightElig.body.items[0], weightOrig), weight: "99" };
    const badWeightDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: weightSale.body.id,
        originalValueUsed: weightOrig,
        replacementValue: parseFloat(buildReplacement(weightReplProd.id, weightReplProd.name, String(weightReplProd.weight)).lineTotal),
        returnedItems: [badReturned],
        replacementItems: [buildReplacement(weightReplProd.id, weightReplProd.name, String(weightReplProd.weight))],
      }),
    });
    track(tracker, "exchanges", badWeightDraft.body?.id);
    const badWeightConfirm = await api(`/exchanges/${badWeightDraft.body?.id}/confirm`, owner.cookie, { method: "POST" });
    expect(
      "mismatched_returned_weight_rejected",
      badWeightConfirm.status === 409 && /weight does not match/i.test(badWeightConfirm.body?.error ?? ""),
      badWeightConfirm.body?.error ?? `HTTP ${badWeightConfirm.status}`,
    );

    const negativeReq = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: valSale.body.id,
        returnedItems: [buildReturned(valElig.body.items[0], valOrig)],
        replacementItems: [negativeLine],
        ownerExceptionUsed: true,
      }),
    });
    expect(
      "negative_values_rejected",
      negativeReq.status === 400 && /negative|invalid/i.test(negativeReq.body?.error ?? ""),
      negativeReq.body?.error ?? "",
    );

    const badGstLine = {
      ...goodLine,
      gstAmount: "-50",
      lineTotal: String(round(parseFloat(goodLine.taxableValue) - 50)),
    };
    const badGstReq = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: valSale.body.id,
        returnedItems: [buildReturned(valElig.body.items[0], valOrig)],
        replacementItems: [badGstLine],
        ownerExceptionUsed: true,
      }),
    });
    expect(
      "invalid_gst_rejected",
      badGstReq.status === 400 && /GST|gst/i.test(badGstReq.body?.error ?? ""),
      badGstReq.body?.error ?? "",
    );

    const lowerValProd = await mkProduct("lower-val-repl", "gold", 2);
    const { sale: lowerValSale } = await createSale(owner, customerId, await mkProduct("lower-val-src", "gold", 1));
    track(tracker, "sales", lowerValSale.body?.id);
    const lowerElig = await api(`/sales/${lowerValSale.body.id}/exchange-eligibility`, owner.cookie);
    const lowerOrig = lowerElig.body.items[0].suggestedExchangeValue;
    const lowerLine = buildReplacement(lowerValProd.id, lowerValProd.name, "0.15", Math.max(1, lowerOrig - 2500));
    const serverLowerDraft = await api("/exchanges", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        originalSaleId: lowerValSale.body.id,
        originalValueUsed: lowerOrig,
        replacementValue: parseFloat(lowerLine.lineTotal),
        returnedItems: [buildReturned(lowerElig.body.items[0], lowerOrig)],
        replacementItems: [lowerLine],
      }),
    });
    track(tracker, "exchanges", serverLowerDraft.body?.id);
    expect(
      "server_validated_lower_value_adjustment",
      serverLowerDraft.status === 201 &&
        serverLowerDraft.body?.differenceDirection === "adjustment" &&
        parseFloat(serverLowerDraft.body?.customerDueAmount) === 0,
      serverLowerDraft.body?.differenceDirection ?? "",
    );

    const listStart = Date.now();
    const exchangeList = await api("/exchanges", owner.cookie);
    const listMs = Date.now() - listStart;
    expect(
      "exchange_list_responds",
      exchangeList.status === 200 && Array.isArray(exchangeList.body) && listMs < 5000,
      `${listMs}ms rows=${exchangeList.body?.length ?? 0}`,
    );

    const failed = checks.filter((c) => !c.ok);
    console.log("\nSUMMARY:", failed.length === 0 ? "ALL PASS" : `${failed.length} FAIL`);
    if (failed.length) {
      for (const f of failed) console.log(" FAIL:", f.name, f.detail);
      process.exitCode = 1;
    }
  } finally {
    await cleanupTracked(tracker, owner.cookie);
  }
}

void main();
