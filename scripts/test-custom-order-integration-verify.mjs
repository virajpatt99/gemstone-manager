/**
 * Custom orders + bill-only integration — gemstone_bizref_verify @ :8081 only.
 * Refuses Supabase/production URLs. Requires PGPASSWORD or embedded local password.
 *
 * Run: node scripts/test-custom-order-integration-verify.mjs --require-isolated-clone
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { ensureE2eOwnerOnPool } from "./ensure-e2e-owner-bizref-verify.mjs";
import {
  assertLocalBizrefDatabaseUrl,
  connectionStringForLocalPool,
  LOCAL_BIZREF_DB_NAME,
  parseRequireIsolatedClone,
  resolveBusinessRefLocalUrl,
} from "./lib/business-ref-local-db.mjs";
import { loadLocalBizrefEnv } from "./lib/load-local-bizref-env.mjs";
import { fetchApiHealthz } from "./lib/ensure-bizref-verify-api.mjs";
import {
  spawnIsolatedVerifyApi,
  stopIsolatedVerifyApi,
} from "./lib/spawn-isolated-verify-api.mjs";
import { E2E_PREFIX, OWNER_MOBILE, OWNER_PIN, e2eName, e2eMobile } from "./e2e-helpers.mjs";
import { attachCustomisedLineOrder } from "../artifacts/jewelry-shop/src/lib/customOrderFulfilment.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");

const TEST_PORT = 8082;
const RUN = Date.now();

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

async function login(base, mobile, pin) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile, pin }),
  });
  const cookies = res.headers.getSetCookie?.() ?? [];
  const cookie = cookies.map((c) => c.split(";")[0]).join("; ");
  const body = await res.json().catch(() => null);
  return { status: res.status, cookie, body };
}

async function api(base, path, cookie, opts = {}) {
  const res = await fetch(`${base}/api${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

function saleLine(productId, rate = 6000) {
  const net = 10;
  const metal = net * rate;
  const making = 500;
  const taxable = metal + making;
  const gst = Math.round(taxable * 0.03 * 100) / 100;
  const lineTotal = Math.round((taxable + gst) * 100) / 100;
  return {
    productId,
    pcs: 1,
    netWeight: net,
    grossWeight: net,
    metalValue: metal,
    makingChargeType: "fixed",
    makingChargeValue: 500,
    makingChargeAmount: making,
    taxableValue: taxable,
    gstAmount: gst,
    lineTotal,
  };
}

async function createMinimalSale(base, cookie, customerId, productId, extra = {}) {
  const item = saleLine(productId);
  const total = item.lineTotal;
  const { idempotencyKey, ...rest } = extra;
  return api(base, "/sales", cookie, {
    method: "POST",
    body: JSON.stringify({
      idempotencyKey: idempotencyKey ?? randomUUID(),
      customerId,
      saleDate: new Date().toISOString().split("T")[0],
      totalAmount: total,
      advancePaid: total,
      paymentMethod: "cash",
      metalRate: 6000,
      gstAmount: item.gstAmount,
      items: [item],
      ...rest,
    }),
  });
}

async function stockMovementCount(pool, productId) {
  const { rows } = await pool.query(
    "SELECT COUNT(*)::int AS c FROM stock_movements WHERE product_id = $1",
    [productId],
  );
  return rows[0]?.c ?? 0;
}

const SNAPSHOT_TABLES = ["customers", "products", "sales", "custom_orders"];

async function snapshotBusinessIds(pool) {
  const snap = {};
  for (const table of SNAPSHOT_TABLES) {
    const { rows } = await pool.query(`SELECT id FROM ${table} ORDER BY id`);
    snap[table] = rows.map((r) => Number(r.id));
  }
  return snap;
}

async function snapshotCounters(pool) {
  const { rows } = await pool.query("SELECT namespace, last_value FROM business_ref_counters");
  return new Map(rows.map((r) => [r.namespace, Number(r.last_value)]));
}

const uniqueInts = (ids) => [...new Set(ids.filter((id) => id != null).map(Number))];

/**
 * Deletes only rows proven to belong to this run: IDs returned by the API during this run whose
 * names carry this run's unique E2E prefix, plus sales/orders attached to those run-owned customers.
 * Single transaction — any ownership mismatch or FK error deletes nothing.
 */
async function cleanupRunFixtures(pool, fixtures) {
  const owned = `${E2E_PREFIX} `;
  const customerIds = uniqueInts(fixtures.customers);
  const productIds = uniqueInts(fixtures.products);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: custRows } = await client.query(
      "SELECT id, name FROM customers WHERE id = ANY($1::int[])",
      [customerIds],
    );
    const { rows: prodRows } = await client.query(
      "SELECT id, name FROM products WHERE id = ANY($1::int[])",
      [productIds],
    );
    for (const r of [...custRows, ...prodRows]) {
      if (!String(r.name ?? "").startsWith(owned)) {
        throw new Error(`refusing cleanup: row ${r.id} (${r.name}) is not owned by run ${E2E_PREFIX}`);
      }
    }
    const { rows: saleRows } = await client.query(
      "SELECT id, customer_id FROM sales WHERE id = ANY($1::int[]) OR customer_id = ANY($2::int[])",
      [uniqueInts(fixtures.sales), customerIds],
    );
    const { rows: orderRows } = await client.query(
      "SELECT id, customer_id FROM custom_orders WHERE id = ANY($1::int[]) OR customer_id = ANY($2::int[])",
      [uniqueInts(fixtures.orders), customerIds],
    );
    for (const r of [...saleRows, ...orderRows]) {
      if (!customerIds.includes(Number(r.customer_id))) {
        throw new Error(`refusing cleanup: sale/order ${r.id} belongs to non-run customer ${r.customer_id}`);
      }
    }
    const saleIds = saleRows.map((r) => Number(r.id));
    const orderIds = orderRows.map((r) => Number(r.id));

    await client.query("DELETE FROM custom_orders WHERE id = ANY($1::int[])", [orderIds]);
    await client.query(
      "DELETE FROM stock_movements WHERE (entity_type = 'sale' AND entity_id = ANY($1::int[])) OR product_id = ANY($2::int[])",
      [saleIds, productIds],
    );
    await client.query(
      `DELETE FROM audit_logs WHERE (entity = 'sale' AND entity_id = ANY($1::int[]))
         OR (entity = 'product' AND entity_id = ANY($2::int[]))
         OR (entity = 'custom_order' AND entity_id = ANY($3::int[]))
         OR (entity = 'customer' AND entity_id = ANY($4::int[]))`,
      [saleIds, productIds, orderIds, customerIds],
    );
    await client.query("DELETE FROM historical_bills WHERE import_source = ANY($1::text[])", [
      saleIds.map((id) => `sale:${id}`),
    ]);
    await client.query("DELETE FROM payments WHERE sale_id = ANY($1::int[])", [saleIds]);
    await client.query("DELETE FROM sale_items WHERE sale_id = ANY($1::int[])", [saleIds]);
    await client.query("DELETE FROM sales WHERE id = ANY($1::int[])", [saleIds]);
    await client.query("DELETE FROM opening_stock_records WHERE product_id = ANY($1::int[])", [productIds]);
    await client.query("DELETE FROM stock_adjustments WHERE product_id = ANY($1::int[])", [productIds]);
    await client.query("DELETE FROM product_images WHERE product_id = ANY($1::int[])", [productIds]);
    await client.query("DELETE FROM products WHERE id = ANY($1::int[])", [productIds]);
    await client.query("DELETE FROM customers WHERE id = ANY($1::int[])", [customerIds]);
    await client.query("COMMIT");
    return { customerIds, productIds, saleIds, orderIds };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

async function verifyCleanup(pool, before, removed, countersBefore) {
  const after = await snapshotBusinessIds(pool);
  for (const table of SNAPSHOT_TABLES) {
    const pre = new Set(before[table]);
    const post = new Set(after[table]);
    const missing = [...pre].filter((id) => !post.has(id));
    const leftover = [...post].filter((id) => !pre.has(id));
    check(`preexisting_${table}_preserved`, missing.length === 0, missing.length ? `missing=${missing}` : `n=${pre.size}`);
    check(`no_leftover_${table}`, leftover.length === 0, leftover.length ? `leftover=${leftover}` : "");
  }
  const { rows: hist } = await pool.query(
    `SELECT
       (SELECT COUNT(*)::int FROM historical_bills WHERE import_source = ANY($1::text[])) AS bills,
       (SELECT COUNT(*)::int FROM audit_logs WHERE (entity = 'sale' AND entity_id = ANY($2::int[]))
          OR (entity = 'product' AND entity_id = ANY($3::int[]))) AS audits,
       (SELECT COUNT(*)::int FROM opening_stock_records WHERE product_id = ANY($3::int[])) AS opening,
       (SELECT COUNT(*)::int FROM stock_movements WHERE product_id = ANY($3::int[])) AS movements`,
    [removed.saleIds.map((id) => `sale:${id}`), removed.saleIds, removed.productIds],
  );
  const h = hist[0];
  check(
    "no_leftover_history_rows",
    h.bills === 0 && h.audits === 0 && h.opening === 0 && h.movements === 0,
    `bills=${h.bills} audits=${h.audits} opening=${h.opening} movements=${h.movements}`,
  );

  // Products created through the real API consume display-code sequence numbers; counters may only advance.
  const countersAfter = await snapshotCounters(pool);
  const regressed = [];
  const advanced = [];
  for (const [ns, val] of countersBefore) {
    if (!countersAfter.has(ns)) regressed.push(`${ns}:deleted`);
    else if (countersAfter.get(ns) < val) regressed.push(`${ns}:${val}->${countersAfter.get(ns)}`);
    else if (countersAfter.get(ns) > val) advanced.push(`${ns}:${val}->${countersAfter.get(ns)}`);
  }
  const added = [...countersAfter.keys()].filter((ns) => !countersBefore.has(ns));
  check("counters_monotonic", regressed.length === 0, regressed.length ? regressed.join(",") : `advanced=${advanced.join(",") || "none"}${added.length ? ` added=${added.join(",")}` : ""}`);
}

async function main() {
  loadLocalBizrefEnv(root);
  parseRequireIsolatedClone();
  if (!process.env.BUSINESS_REF_DRY_RUN_DATABASE_URL?.trim()) {
    process.env.BUSINESS_REF_DRY_RUN_DATABASE_URL =
      "postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify";
  }
  if (/supabase|pooler\.supabase|aws-[0-9]+-/.test(process.env.DATABASE_URL ?? "")) {
    delete process.env.DATABASE_URL;
  }

  let connectionString;
  try {
    const { url: baseUrl } = resolveBusinessRefLocalUrl({ requireIsolated: true });
    const effectiveUrl = process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim() || baseUrl;
    assertLocalBizrefDatabaseUrl(baseUrl);
    assertLocalBizrefDatabaseUrl(effectiveUrl);
    connectionString = connectionStringForLocalPool(effectiveUrl);
  } catch (err) {
    console.error("SKIP: isolated local DB not configured:", err?.message ?? err);
    process.exit(2);
  }

  const pool = new pg.Pool({ connectionString, max: 6 });
  let apiPid = null;
  let apiBase = null;
  const fixtures = { customers: [], products: [], sales: [], orders: [] };

  const { rows: dbRow } = await pool.query(
    "SELECT current_database() AS db, inet_server_addr()::text AS addr",
  );
  const dbName = dbRow[0]?.db;
  const serverAddr = String(dbRow[0]?.addr ?? "");
  const localAddr = serverAddr === "" || /^(127\.0\.0\.1|::1)(\/\d+)?$/.test(serverAddr);
  check("db_isolated", dbName === LOCAL_BIZREF_DB_NAME && localAddr, `${dbName} @ ${serverAddr || "socket"}`);
  if (dbName !== LOCAL_BIZREF_DB_NAME || !localAddr) {
    await pool.end().catch(() => undefined);
    console.error("ABORT: database identity mismatch — no writes performed");
    process.exit(1);
  }
  const idsBefore = await snapshotBusinessIds(pool);
  const countersBefore = await snapshotCounters(pool);

  const trackSale = (res) => {
    if ((res.status === 200 || res.status === 201) && res.body?.id) fixtures.sales.push(res.body.id);
    return res;
  };
  const sale = async (...args) => trackSale(await createMinimalSale(...args));

  try {
    const spawned = await spawnIsolatedVerifyApi(TEST_PORT);
    apiPid = spawned.pid;
    apiBase = spawned.baseUrl;

    const health = (await fetchApiHealthz(apiBase)).body;
    check("api_healthz_verify_db", health?.database === LOCAL_BIZREF_DB_NAME, `database=${health?.database ?? "?"}`);
    if (health?.database !== LOCAL_BIZREF_DB_NAME) throw new Error("API database identity mismatch — aborting before writes");

    await ensureE2eOwnerOnPool(pool);
    const owner = await login(apiBase, OWNER_MOBILE, OWNER_PIN);
    check("owner_login", owner.status === 200 && !!owner.cookie);
    if (!owner.cookie) throw new Error("login failed");

    const unauth = await api(apiBase, "/custom-orders", "", { method: "GET" });
    check("custom_orders_unauth", unauth.status === 401, `status=${unauth.status}`);

    const custRes = await api(apiBase, "/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("CO Cust A"), mobile: e2eMobile("6") }),
    });
    check("create_customer_a", custRes.status === 201);
    const customerA = custRes.body?.id;
    if (customerA) fixtures.customers.push(customerA);

    const custB = await api(apiBase, "/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("CO Cust B"), mobile: e2eMobile("5") }),
    });
    const customerB = custB.body?.id;
    if (customerB) fixtures.customers.push(customerB);

    const billProd = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Bill line"),
        category: "rings",
        weight: "10",
        purity: "22K",
        metal_type: "gold",
        origin_type: "bill_only",
        quantity: 1,
      }),
    });
    check(
      "create_bill_only_product",
      billProd.status === 201,
      `status=${billProd.status} error=${billProd.body?.error ?? ""}`,
    );
    const billProductId = billProd.body?.id;
    if (billProductId) fixtures.products.push(billProductId);
    if (!billProductId) {
      throw new Error(`create_bill_only_product failed first: ${billProd.body?.error ?? billProd.status}`);
    }

    const movBefore = await stockMovementCount(pool, billProductId);
    const saleBill = await sale(apiBase, owner.cookie, customerA, billProductId);
    check("bill_only_sale", saleBill.status === 201, `status=${saleBill.status}`);
    const billSaleId = saleBill.body?.id;
    if (billSaleId) fixtures.sales.push(billSaleId);
    const movAfterSale = await stockMovementCount(pool, billProductId);
    check("bill_only_no_ledger_on_sale", movAfterSale === movBefore, `${movBefore}->${movAfterSale}`);

    const voidBill = await api(apiBase, `/sales/${billSaleId}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "E2E bill-only void test" }),
    });
    check("bill_only_void", voidBill.status === 200, `status=${voidBill.status}`);
    const movAfterVoid = await stockMovementCount(pool, billProductId);
    check("bill_only_no_ledger_on_void", movAfterVoid === movBefore, `${movAfterVoid}`);

    // Customised workflow (New Sale sheet: bill_only product + custom order + bill link + product photo)
    const customisedProd = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Customised ring"),
        category: "rings",
        weight: "8.5",
        purity: "22K",
        metal_type: "gold",
        origin_type: "bill_only",
        quantity: 1,
      }),
    });
    check("customised_bill_only_product", customisedProd.status === 201, `status=${customisedProd.status}`);
    const customisedProductId = customisedProd.body?.id;
    if (customisedProductId) fixtures.products.push(customisedProductId);

    const customisedOrderRes = await api(apiBase, "/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: customerA,
        description: e2eName("Customised sheet order"),
        category: "rings",
        status: "requested",
      }),
    });
    check("customised_create_order", customisedOrderRes.status === 201);
    const customisedOrderId = customisedOrderRes.body?.id;
    if (customisedOrderId) fixtures.orders.push(customisedOrderId);

    const linkProduct = await api(apiBase, `/custom-orders/${customisedOrderId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "bill_draft", productId: customisedProductId }),
    });
    check("customised_order_bill_draft", linkProduct.status === 200 && linkProduct.body?.status === "bill_draft");

    const movCustomBefore = customisedProductId
      ? await stockMovementCount(pool, customisedProductId)
      : 0;
    const customisedSale = await sale(apiBase, owner.cookie, customerA, customisedProductId, {
      customOrderId: customisedOrderId,
    });
    check(
      "customised_bill_with_order_link",
      customisedSale.status === 201,
      `status=${customisedSale.status} body=${JSON.stringify(customisedSale.body)}`,
    );
    const customisedSaleId = customisedSale.body?.id;
    if (customisedSaleId) fixtures.sales.push(customisedSaleId);
    if (customisedProductId) {
      const movCustomAfter = await stockMovementCount(pool, customisedProductId);
      check("customised_bill_no_stock_ledger", movCustomAfter === movCustomBefore, `${movCustomBefore}->${movCustomAfter}`);
    }

    const customisedOrderLoaded = await api(apiBase, `/custom-orders/${customisedOrderId}`, owner.cookie);
    check(
      "customised_order_linked_sale",
      customisedOrderLoaded.body?.saleId === customisedSaleId
        && customisedOrderLoaded.body?.status === "fulfilled",
    );
    const listOrders = await api(apiBase, "/custom-orders", owner.cookie);
    check(
      "customised_order_in_list",
      Array.isArray(listOrders.body)
        && listOrders.body.some((o) => o.id === customisedOrderId && o.saleId === customisedSaleId),
    );

    // Bound storage URL shape required by validateProductBoundImageUrl (same as inventory-upgrade E2E).
    const photoPath = `/api/storage/products/products/${customisedProductId}/${encodeURIComponent(`custom-order-photo-${RUN}.jpg`)}`;
    const addPhoto = await api(apiBase, `/products/${customisedProductId}/images`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ url: photoPath }),
    });
    check(
      "customised_product_photo",
      addPhoto.status === 201,
      `status=${addPhoto.status} err=${addPhoto.body?.error ?? ""}`,
    );
    const productReload = await api(apiBase, `/products/${customisedProductId}`, owner.cookie);
    check(
      "customised_photo_on_product",
      Array.isArray(productReload.body?.images)
        && productReload.body.images.some((img) => img.url === photoPath),
    );
    const orderReload = await api(apiBase, `/custom-orders/${customisedOrderId}`, owner.cookie);
    check(
      "customised_order_stable_after_photo",
      orderReload.body?.saleId === customisedSaleId && orderReload.body?.productId === customisedProductId,
    );

    const orderRes = await api(apiBase, "/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: customerA,
        description: e2eName("Ring order"),
        status: "requested",
      }),
    });
    check("create_custom_order", orderRes.status === 201);
    const orderId = orderRes.body?.id;
    if (orderId) fixtures.orders.push(orderId);

    const toInProgress = await api(apiBase, `/custom-orders/${orderId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "in_progress" }),
    });
    check("order_to_in_progress", toInProgress.status === 200, `status=${toInProgress.status} error=${toInProgress.body?.error ?? ""}`);
    const toReady = await api(apiBase, `/custom-orders/${orderId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "ready" }),
    });
    check("order_to_ready", toReady.status === 200, `status=${toReady.status} error=${toReady.body?.error ?? ""}`);

    const invProd = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Stock ring"),
        category: "rings",
        weight: "10",
        purity: "22K",
        metal_type: "gold",
        quantity: 0,
      }),
    });
    const invProductId = invProd.body?.id;
    if (invProductId) fixtures.products.push(invProductId);
    const openingStock = await api(apiBase, "/opening-stock", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ productId: invProductId, quantity: 1, reason: "E2E custom order stock" }),
    });
    check(
      "opening_stock_for_fulfil",
      openingStock.status === 201,
      `status=${openingStock.status} error=${openingStock.body?.error ?? ""}`,
    );

    const badCustomerSale = await sale(apiBase, owner.cookie, customerB, invProductId, {
      customOrderId: orderId,
    });
    check(
      "fulfil_wrong_customer",
      badCustomerSale.status === 400 && String(badCustomerSale.body?.error ?? "").includes("customer"),
      `status=${badCustomerSale.status} body=${JSON.stringify(badCustomerSale.body)}`,
    );

    const goodSale = await sale(apiBase, owner.cookie, customerA, invProductId, {
      customOrderId: orderId,
    });
    check(
      "fulfil_ok",
      goodSale.status === 201,
      `status=${goodSale.status} body=${JSON.stringify(goodSale.body)}`,
    );
    const fulfilSaleId = goodSale.body?.id;
    if (fulfilSaleId) fixtures.sales.push(fulfilSaleId);

    const orderAfter = await api(apiBase, `/custom-orders/${orderId}`, owner.cookie);
    check("order_fulfilled", orderAfter.body?.status === "fulfilled" && orderAfter.body?.saleId === fulfilSaleId);

    const dupSale = await sale(apiBase, owner.cookie, customerA, invProductId, {
      customOrderId: orderId,
    });
    check("duplicate_fulfil_blocked", dupSale.status === 400, `status=${dupSale.status}`);

    const voidFulfil = await api(apiBase, `/sales/${fulfilSaleId}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "E2E void linked custom order" }),
    });
    check("void_fulfilment_sale", voidFulfil.status === 200);

    const orderReview = await api(apiBase, `/custom-orders/${orderId}`, owner.cookie);
    check("order_fulfilment_review", orderReview.body?.status === "fulfilment_review");
    check("order_keeps_sale_link", orderReview.body?.saleId === fulfilSaleId);

    const rebillWithoutApprove = await sale(apiBase, owner.cookie, customerA, invProductId, {
      customOrderId: orderId,
    });
    check("rebill_before_approve_blocked", rebillWithoutApprove.status === 400);

    const approve = await api(apiBase, `/custom-orders/${orderId}/approve-rebill`, owner.cookie, {
      method: "POST",
    });
    check("approve_rebill", approve.status === 200 && approve.body?.status === "ready_for_rebill");

    const replacement = await sale(apiBase, owner.cookie, customerA, billProductId, {
      customOrderId: orderId,
    });
    check("replacement_sale", replacement.status === 201, `status=${replacement.status}`);
    const replacementId = replacement.body?.id;
    if (replacementId) fixtures.sales.push(replacementId);

    const orderFinal = await api(apiBase, `/custom-orders/${orderId}`, owner.cookie);
    check("replacement_linked", orderFinal.body?.replacementSaleId === replacementId);
    check("original_sale_preserved", orderFinal.body?.saleId === fulfilSaleId);

    const secondReplacement = await sale(apiBase, owner.cookie, customerA, billProductId, {
      customOrderId: orderId,
    });
    check("second_replacement_blocked", secondReplacement.status === 400);

    // Separate SKU so fulfilment stock (invProductId) is not consumed before fulfil_ok.
    const invPlainProd = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Plain inv ring"),
        category: "rings",
        weight: "10",
        purity: "22K",
        metal_type: "gold",
        quantity: 0,
      }),
    });
    const invPlainProductId = invPlainProd.body?.id;
    if (invPlainProductId) fixtures.products.push(invPlainProductId);
    const openingPlain = await api(apiBase, "/opening-stock", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        productId: invPlainProductId,
        quantity: 1,
        reason: "E2E plain inventory sale",
      }),
    });
    check("opening_stock_for_plain_inv_sale", openingPlain.status === 201, `status=${openingPlain.status}`);
    const plainInvSale = await sale(apiBase, owner.cookie, customerA, invPlainProductId);
    check("inventory_sale_without_custom_order", plainInvSale.status === 201, `status=${plainInvSale.status}`);
    const plainSaleId = plainInvSale.body?.id;
    if (plainSaleId) fixtures.sales.push(plainSaleId);
    const { rows: coForPlain } = await pool.query(
      "SELECT COUNT(*)::int AS c FROM custom_orders WHERE sale_id = $1",
      [plainSaleId],
    );
    check("inventory_sale_no_custom_order_row", (coForPlain[0]?.c ?? 0) === 0, `count=${coForPlain[0]?.c}`);

    const concurrentKey = randomUUID();
    const p1 = sale(apiBase, owner.cookie, customerA, billProductId, {
      idempotencyKey: concurrentKey,
    });
    const p2 = sale(apiBase, owner.cookie, customerA, billProductId, {
      idempotencyKey: concurrentKey,
    });
    const [r1, r2] = await Promise.all([p1, p2]);
    check(
      "idempotency_concurrent",
      (r1.status === 201 || r1.status === 200)
        && (r2.status === 201 || r2.status === 200)
        && r1.body?.id != null
        && r1.body?.id === r2.body?.id,
      `key=${concurrentKey} sameKey=true statuses=${r1.status},${r2.status} ids=${r1.body?.id},${r2.body?.id} errors=${r1.body?.error ?? ""},${r2.body?.error ?? ""} sameSale=${r1.body?.id != null && r1.body?.id === r2.body?.id}`,
    );

    // New Sale "Create sale / bill" from an existing Ready order, adding the line via the Customised sheet.
    const orderCount = async (cid) =>
      (await pool.query("SELECT COUNT(*)::int AS c FROM custom_orders WHERE customer_id = $1", [cid])).rows[0].c;
    const salesForKey = async (key) =>
      (await pool.query("SELECT COUNT(*)::int AS c FROM sales WHERE idempotency_key = $1", [key])).rows[0].c;
    const orderApiDeps = {
      createOrder: async (payload) => {
        const r = await api(apiBase, "/custom-orders", owner.cookie, { method: "POST", body: JSON.stringify(payload) });
        if (r.status !== 201 || !r.body?.id) throw new Error(r.body?.error ?? `custom order create ${r.status}`);
        fixtures.orders.push(r.body.id);
        return r.body.id;
      },
      patchOrder: async (id, patch) => {
        const r = await api(apiBase, `/custom-orders/${id}`, owner.cookie, { method: "PATCH", body: JSON.stringify(patch) });
        if (r.status !== 200) throw new Error(r.body?.error ?? `custom order patch ${r.status}`);
      },
    };
    const createBillOnly = async (label) => {
      const r = await api(apiBase, "/products", owner.cookie, {
        method: "POST",
        body: JSON.stringify({
          name: e2eName(label),
          category: "rings",
          weight: "10",
          purity: "22K",
          metal_type: "gold",
          origin_type: "bill_only",
          quantity: 1,
        }),
      });
      if (r.body?.id) fixtures.products.push(r.body.id);
      if (r.status !== 201 || !r.body?.id) throw new Error(`bill-only product create ${r.status}`);
      return r.body.id;
    };
    const createReadyOrder = async (label) => {
      const id = await orderApiDeps.createOrder({ customerId: customerA, description: e2eName(label) });
      await orderApiDeps.patchOrder(id, { status: "in_progress" });
      await orderApiDeps.patchOrder(id, { status: "ready" });
      return id;
    };
    const loadOrder = async (id) => (await api(apiBase, `/custom-orders/${id}`, owner.cookie)).body;

    const existingOrderId = await createReadyOrder("Fulfil existing order");
    const ordersBeforeFulfil = await orderCount(customerA);
    const fulfilLineId = await createBillOnly("Fulfil customised line");
    const attachedId = await attachCustomisedLineOrder(
      existingOrderId,
      fulfilLineId,
      { customerId: customerA, description: e2eName("Must not be created") },
      orderApiDeps,
    );
    check("fulfil_sheet_reuses_existing_order", attachedId === existingOrderId, `attached=${attachedId}`);
    check(
      "fulfil_sheet_creates_no_order",
      (await orderCount(customerA)) === ordersBeforeFulfil,
      `orders ${ordersBeforeFulfil}->${await orderCount(customerA)}`,
    );

    const retryKey = randomUUID();
    const wrongCustomer = await sale(apiBase, owner.cookie, customerB, fulfilLineId, {
      customOrderId: attachedId,
      idempotencyKey: retryKey,
    });
    check(
      "fulfil_wrong_customer_rejected",
      wrongCustomer.status === 400 && String(wrongCustomer.body?.error ?? "").includes("customer"),
      `status=${wrongCustomer.status}`,
    );
    const badTotal = await sale(apiBase, owner.cookie, customerA, fulfilLineId, {
      customOrderId: attachedId,
      idempotencyKey: retryKey,
      totalAmount: 1,
    });
    check("fulfil_bad_total_rejected", badTotal.status === 400, `status=${badTotal.status}`);
    const unauthSale = await createMinimalSale(apiBase, "", customerA, fulfilLineId, {
      customOrderId: attachedId,
      idempotencyKey: retryKey,
    });
    check("fulfil_unauth_rejected", unauthSale.status === 401, `status=${unauthSale.status}`);
    const afterFailures = await loadOrder(attachedId);
    check(
      "fulfil_order_retryable_after_failures",
      afterFailures?.status === "ready" && afterFailures?.saleId == null,
      `status=${afterFailures?.status} saleId=${afterFailures?.saleId}`,
    );
    check("fulfil_failed_attempts_wrote_no_sale", (await salesForKey(retryKey)) === 0);

    const fulfilSale = await sale(apiBase, owner.cookie, customerA, fulfilLineId, {
      customOrderId: attachedId,
      idempotencyKey: retryKey,
    });
    const fulfilSaleId2 = fulfilSale.body?.id;
    check("fulfil_retry_same_key_succeeds", fulfilSale.status === 201, `status=${fulfilSale.status}`);
    const fulfilledOrder = await loadOrder(attachedId);
    check(
      "fulfil_sale_links_original_order",
      fulfilledOrder?.status === "fulfilled" && fulfilledOrder?.saleId === fulfilSaleId2,
      `status=${fulfilledOrder?.status} saleId=${fulfilledOrder?.saleId}`,
    );
    const { rows: linkedRows } = await pool.query(
      "SELECT id FROM custom_orders WHERE sale_id = $1 OR replacement_sale_id = $1",
      [fulfilSaleId2],
    );
    check(
      "fulfil_sale_links_exactly_one_order",
      linkedRows.length === 1 && Number(linkedRows[0].id) === attachedId,
      `linked=${linkedRows.map((r) => r.id)}`,
    );
    check("fulfil_no_duplicate_order", (await orderCount(customerA)) === ordersBeforeFulfil);

    const replay = await sale(apiBase, owner.cookie, customerA, fulfilLineId, {
      customOrderId: attachedId,
      idempotencyKey: retryKey,
    });
    check("fulfil_replay_returns_same_sale", replay.status === 200 && replay.body?.id === fulfilSaleId2, `status=${replay.status}`);
    check("fulfil_replay_single_sale_row", (await salesForKey(retryKey)) === 1);

    const secondFulfil = await sale(apiBase, owner.cookie, customerA, fulfilLineId, { customOrderId: attachedId });
    check("fulfil_second_time_blocked", secondFulfil.status === 400, `status=${secondFulfil.status}`);
    const afterSecond = await loadOrder(attachedId);
    check(
      "fulfil_order_unchanged_after_second_attempt",
      afterSecond?.status === "fulfilled" && afterSecond?.saleId === fulfilSaleId2,
    );

    const raceOrderId = await createReadyOrder("Concurrent fulfil");
    const raceLineId = await createBillOnly("Concurrent fulfil line");
    const raceKeys = [randomUUID(), randomUUID()];
    const raceResults = await Promise.all(
      raceKeys.map((idempotencyKey) =>
        sale(apiBase, owner.cookie, customerA, raceLineId, { customOrderId: raceOrderId, idempotencyKey })),
    );
    const winners = raceResults.filter((r) => r.status === 201);
    check(
      "concurrent_fulfil_single_winner",
      winners.length === 1 && raceResults.some((r) => r.status === 400),
      `statuses=${raceResults.map((r) => r.status)}`,
    );
    const raceSaleRows = (await salesForKey(raceKeys[0])) + (await salesForKey(raceKeys[1]));
    check("concurrent_fulfil_single_sale_row", raceSaleRows === 1, `rows=${raceSaleRows}`);
    const raceOrder = await loadOrder(raceOrderId);
    check("concurrent_fulfil_links_winner", raceOrder?.saleId === winners[0]?.body?.id);

    const newLineId = await createBillOnly("New customised order line");
    const ordersBeforeNew = await orderCount(customerA);
    const newOrderId = await attachCustomisedLineOrder(
      null,
      newLineId,
      {
        customerId: customerA,
        description: e2eName("New customised order"),
        category: "rings",
        metalType: "gold",
        purity: "22K",
        grossWeight: "10",
        netWeight: "10",
        makingChargeType: "fixed",
      },
      orderApiDeps,
    );
    check(
      "new_customised_order_created_once",
      (await orderCount(customerA)) === ordersBeforeNew + 1 && newOrderId !== existingOrderId,
    );
    const newOrder = await loadOrder(newOrderId);
    check(
      "new_customised_order_bill_draft_with_product",
      newOrder?.status === "bill_draft" && newOrder?.productId === newLineId,
      `status=${newOrder?.status} productId=${newOrder?.productId}`,
    );
    check(
      "new_customised_order_not_ready_before_sale",
      newOrder?.status !== "ready" && newOrder?.saleId == null,
    );

    const abandonKey = randomUUID();
    const abandonFail = await sale(apiBase, owner.cookie, customerB, newLineId, {
      customOrderId: newOrderId,
      idempotencyKey: abandonKey,
    });
    check("abandoned_draft_failed_sale_rejected", abandonFail.status === 400, `status=${abandonFail.status}`);
    const afterAbandonFail = await loadOrder(newOrderId);
    check(
      "abandoned_draft_stays_bill_draft_after_failed_sale",
      afterAbandonFail?.status === "bill_draft" && afterAbandonFail?.saleId == null,
      `status=${afterAbandonFail?.status} saleId=${afterAbandonFail?.saleId}`,
    );
    check("abandoned_draft_failed_sale_wrote_no_row", (await salesForKey(abandonKey)) === 0);

    const cancelDraft = await api(apiBase, `/custom-orders/${newOrderId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "cancelled" }),
    });
    check("abandon_cancels_bill_draft", cancelDraft.status === 200 && cancelDraft.body?.status === "cancelled");
    const cancelledDraft = await loadOrder(newOrderId);
    check(
      "cancelled_draft_not_fulfilable",
      cancelledDraft?.status === "cancelled" && cancelledDraft?.saleId == null,
    );
    const saleOnCancelled = await sale(apiBase, owner.cookie, customerA, newLineId, {
      customOrderId: newOrderId,
    });
    check("sale_on_cancelled_draft_blocked", saleOnCancelled.status === 400, `status=${saleOnCancelled.status}`);

    // Fresh draft for successful linkage + retry/idempotency (products are not deleted).
    const successLineId = await createBillOnly("Success customised line");
    const successOrderId = await attachCustomisedLineOrder(
      null,
      successLineId,
      {
        customerId: customerA,
        description: e2eName("Success customised order"),
        category: "rings",
        metalType: "gold",
        purity: "22K",
        grossWeight: "10",
        netWeight: "10",
        makingChargeType: "fixed",
      },
      orderApiDeps,
    );
    const successDraft = await loadOrder(successOrderId);
    check(
      "retry_draft_is_bill_draft",
      successDraft?.status === "bill_draft" && successDraft?.productId === successLineId,
    );

    const retryDraftKey = randomUUID();
    const retryWrong = await sale(apiBase, owner.cookie, customerB, successLineId, {
      customOrderId: successOrderId,
      idempotencyKey: retryDraftKey,
    });
    check("retry_draft_wrong_customer_rejected", retryWrong.status === 400);
    const afterRetryFail = await loadOrder(successOrderId);
    check(
      "retry_draft_still_bill_draft",
      afterRetryFail?.status === "bill_draft" && afterRetryFail?.saleId == null,
    );
    const newOrderSale = await sale(apiBase, owner.cookie, customerA, successLineId, {
      customOrderId: successOrderId,
      idempotencyKey: retryDraftKey,
    });
    const newOrderAfter = await loadOrder(successOrderId);
    check(
      "new_customised_order_bill_links",
      newOrderSale.status === 201 && newOrderAfter?.status === "fulfilled" && newOrderAfter?.saleId === newOrderSale.body?.id,
      `status=${newOrderSale.status}`,
    );
    const draftReplay = await sale(apiBase, owner.cookie, customerA, successLineId, {
      customOrderId: successOrderId,
      idempotencyKey: retryDraftKey,
    });
    check(
      "draft_sale_idempotent_replay",
      draftReplay.status === 200 && draftReplay.body?.id === newOrderSale.body?.id,
      `status=${draftReplay.status}`,
    );

    // Repeated Add to Bill: second draft replaces first; cancel previous sheet draft.
    const firstRepeatLine = await createBillOnly("Repeat first line");
    const firstRepeatOrder = await attachCustomisedLineOrder(
      null,
      firstRepeatLine,
      { customerId: customerA, description: e2eName("Repeat first") },
      orderApiDeps,
    );
    const secondRepeatLine = await createBillOnly("Repeat second line");
    const secondRepeatOrder = await attachCustomisedLineOrder(
      null,
      secondRepeatLine,
      { customerId: customerA, description: e2eName("Repeat second") },
      orderApiDeps,
    );
    check("repeated_add_creates_distinct_drafts", firstRepeatOrder !== secondRepeatOrder);
    const cancelFirst = await api(apiBase, `/custom-orders/${firstRepeatOrder}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "cancelled" }),
    });
    check("repeated_add_previous_draft_cancellable", cancelFirst.status === 200);
    const firstAfterCancel = await loadOrder(firstRepeatOrder);
    const secondStillDraft = await loadOrder(secondRepeatOrder);
    check("repeated_add_previous_cancelled", firstAfterCancel?.status === "cancelled");
    check(
      "repeated_add_current_still_draft",
      secondStillDraft?.status === "bill_draft" && secondStillDraft?.saleId == null,
    );
    // bill-only products retained (no delete) even after draft cancel
    const firstProd = await api(apiBase, `/products/${firstRepeatLine}`, owner.cookie);
    const secondProd = await api(apiBase, `/products/${secondRepeatLine}`, owner.cookie);
    check(
      "repeated_add_keeps_bill_only_products",
      firstProd.status === 200 && secondProd.status === 200
        && firstProd.body?.originType === "bill_only"
        && secondProd.body?.originType === "bill_only",
    );
  } finally {
    if (apiPid) {
      try {
        stopIsolatedVerifyApi(apiPid);
      } catch {
        /* already stopped */
      }
    }
    try {
      const removed = await cleanupRunFixtures(pool, fixtures);
      console.log(
        `cleanup_removed: customers=${removed.customerIds.length} products=${removed.productIds.length} sales=${removed.saleIds.length} custom_orders=${removed.orderIds.length}`,
      );
      await verifyCleanup(pool, idsBefore, removed, countersBefore);
    } catch (err) {
      console.error("cleanup_error:", err instanceof Error ? err.message : String(err));
      failed += 1;
    }
    await pool.end().catch(() => undefined);
  }

  if (failed) {
    console.error(`\n${failed} integration check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll custom-order integration checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
