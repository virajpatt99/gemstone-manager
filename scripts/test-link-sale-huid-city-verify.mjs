/**
 * Isolated API round-trip: retrospective link-sale, HUID sale-line snapshot, city persistence.
 * gemstone_bizref_verify only. Refuses Supabase/production.
 *
 * Run: node --experimental-strip-types scripts/test-link-sale-huid-city-verify.mjs --require-isolated-clone
 * Or:  npm exec --prefix scripts tsx -- scripts/test-link-sale-huid-city-verify.mjs --require-isolated-clone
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
import { invoiceFromSavedSale, buildInvoiceHtml } from "../artifacts/jewelry-shop/src/lib/gst-invoice.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");

const TEST_PORT = 8083;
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

async function api(base, apiPath, cookie, opts = {}) {
  const res = await fetch(`${base}/api${apiPath}`, {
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

function saleLine(productId, rate = 6000, extra = {}) {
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
    ...extra,
  };
}

async function cleanupRunFixtures(pool, fixtures) {
  const owned = `${E2E_PREFIX} `;
  const customerIds = [...new Set(fixtures.customers.filter(Boolean).map(Number))];
  const productIds = [...new Set(fixtures.products.filter(Boolean).map(Number))];
  const userIds = [...new Set(fixtures.users.filter(Boolean).map(Number))];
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
        throw new Error(`refusing cleanup: row ${r.id} (${r.name}) not owned by ${E2E_PREFIX}`);
      }
    }
    const { rows: saleRows } = await client.query(
      "SELECT id, customer_id FROM sales WHERE id = ANY($1::int[]) OR customer_id = ANY($2::int[])",
      [[...new Set(fixtures.sales.filter(Boolean).map(Number))], customerIds],
    );
    const { rows: orderRows } = await client.query(
      "SELECT id, customer_id FROM custom_orders WHERE id = ANY($1::int[]) OR customer_id = ANY($2::int[])",
      [[...new Set(fixtures.orders.filter(Boolean).map(Number))], customerIds],
    );
    for (const r of [...saleRows, ...orderRows]) {
      if (!customerIds.includes(Number(r.customer_id))) {
        throw new Error(`refusing cleanup: sale/order ${r.id} customer ${r.customer_id}`);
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
         OR (entity = 'customer' AND entity_id = ANY($3::int[]))`,
      [saleIds, productIds, customerIds],
    );
    await client.query("DELETE FROM historical_bills WHERE import_source = ANY($1::text[])", [
      saleIds.map((id) => `sale:${id}`),
    ]);
    await client.query("DELETE FROM payments WHERE sale_id = ANY($1::int[])", [saleIds]);
    await client.query("DELETE FROM sale_items WHERE sale_id = ANY($1::int[])", [saleIds]);
    await client.query("DELETE FROM sales WHERE id = ANY($1::int[])", [saleIds]);
    await client.query("DELETE FROM product_images WHERE product_id = ANY($1::int[])", [productIds]);
    await client.query("DELETE FROM products WHERE id = ANY($1::int[])", [productIds]);
    await client.query("DELETE FROM customers WHERE id = ANY($1::int[])", [customerIds]);
    if (userIds.length) {
      await client.query(
        `DELETE FROM users WHERE id = ANY($1::int[]) AND name LIKE $2 AND role = 'worker'`,
        [userIds, `${owned}%`],
      );
    }
    await client.query("COMMIT");
    return { customerIds, productIds, saleIds, orderIds };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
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
    console.error("SKIP/BLOCKED: isolated local DB not configured:", err?.message ?? err);
    process.exit(2);
  }

  const pool = new pg.Pool({ connectionString, max: 6 });
  let apiPid = null;
  let apiBase = null;
  const fixtures = { customers: [], products: [], sales: [], orders: [], users: [] };

  const { rows: dbRow } = await pool.query(
    "SELECT current_database() AS db, inet_server_addr()::text AS addr",
  );
  const dbName = dbRow[0]?.db;
  const serverAddr = String(dbRow[0]?.addr ?? "");
  const localAddr = serverAddr === "" || /^(127\.0\.0\.1|::1)(\/\d+)?$/.test(serverAddr);
  check("db_isolated", dbName === LOCAL_BIZREF_DB_NAME && localAddr, `${dbName} @ ${serverAddr || "socket"}`);
  if (dbName !== LOCAL_BIZREF_DB_NAME || !localAddr) {
    await pool.end().catch(() => undefined);
    console.error("ABORT: database identity mismatch — no writes");
    process.exit(1);
  }

  try {
    // Boot API first so startup schema steps 118–119 add HUID columns (idempotent IF NOT EXISTS).
    const spawned = await spawnIsolatedVerifyApi(TEST_PORT);
    apiPid = spawned.pid;
    apiBase = spawned.baseUrl;

    const health = (await fetchApiHealthz(apiBase)).body;
    check("api_healthz_verify_db", health?.database === LOCAL_BIZREF_DB_NAME, `database=${health?.database ?? "?"}`);
    if (health?.database !== LOCAL_BIZREF_DB_NAME) throw new Error("API database identity mismatch");

    const { rows: cols } = await pool.query(`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'
        AND ((table_name = 'products' AND column_name = 'huid')
          OR (table_name = 'sale_items' AND column_name = 'huid'))
    `);
    const colSet = new Set(cols.map((r) => `${r.table_name}.${r.column_name}`));
    check("schema_products_huid", colSet.has("products.huid"));
    check("schema_sale_items_huid", colSet.has("sale_items.huid"));
    if (!colSet.has("products.huid") || !colSet.has("sale_items.huid")) {
      throw new Error("HUID columns missing after API boot (steps 118–119)");
    }

    await ensureE2eOwnerOnPool(pool);
    const owner = await login(apiBase, OWNER_MOBILE, OWNER_PIN);
    check("owner_login", owner.status === 200 && !!owner.cookie);
    if (!owner.cookie) throw new Error("owner login failed");

    // --- Worker (staff, not management) for permission check ---
    const workerMobile = e2eMobile("7");
    const workerCreate = await api(apiBase, "/users", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Link Worker"),
        mobile: workerMobile,
        pin: "1234",
        role: "worker",
      }),
    });
    check("create_worker", workerCreate.status === 201, `status=${workerCreate.status}`);
    if (workerCreate.body?.id) fixtures.users.push(workerCreate.body.id);
    const worker = await login(apiBase, workerMobile, "1234");
    check("worker_login", worker.status === 200 && !!worker.cookie);

    // --- Customers with city ---
    const custA = await api(apiBase, "/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Link Cust A"),
        mobile: e2eMobile("1"),
        city: "Veraval",
        address: "ShouldNotAppearOnInvoice",
      }),
    });
    check("create_customer_city", custA.status === 201 && custA.body?.city === "Veraval");
    const customerA = custA.body?.id;
    if (customerA) fixtures.customers.push(customerA);

    const custB = await api(apiBase, "/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Link Cust B"), mobile: e2eMobile("2"), city: "Junagadh" }),
    });
    const customerB = custB.body?.id;
    if (customerB) fixtures.customers.push(customerB);

    // --- Products ---
    const prod1 = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("HUID Ring"),
        category: "rings",
        weight: "4.5",
        purity: "22K",
        metal_type: "gold",
        origin_type: "bill_only",
        quantity: 1,
      }),
    });
    check("create_product_1", prod1.status === 201);
    const product1 = prod1.body?.id;
    if (product1) fixtures.products.push(product1);

    const prod2 = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("No HUID Pendant"),
        category: "pendants",
        weight: "2.1",
        purity: "22K",
        metal_type: "gold",
        origin_type: "bill_only",
        quantity: 1,
      }),
    });
    const product2 = prod2.body?.id;
    if (product2) fixtures.products.push(product2);

    // --- Bill-first sale (no customOrderId), with HUID on line 1 only ---
    const item1 = saleLine(product1, 6000, { huid: "ab12cd" });
    const item2 = saleLine(product2, 6000);
    const total = item1.lineTotal + item2.lineTotal;
    const gst = item1.gstAmount + item2.gstAmount;
    const saleRes = await api(apiBase, "/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: randomUUID(),
        customerId: customerA,
        saleDate: new Date().toISOString().split("T")[0],
        totalAmount: total,
        advancePaid: total,
        paymentMethod: "cash",
        metalRate: 6000,
        gstAmount: gst,
        items: [item1, item2],
      }),
    });
    check("bill_first_sale", saleRes.status === 201, `status=${saleRes.status} err=${saleRes.body?.error ?? ""}`);
    const saleId = saleRes.body?.id;
    if (saleId) fixtures.sales.push(saleId);

    const { rows: lineRows } = await pool.query(
      "SELECT id, product_id, huid FROM sale_items WHERE sale_id = $1 ORDER BY id",
      [saleId],
    );
    const huidSaleItemId = lineRows[0]?.id != null ? Number(lineRows[0].id) : null;
    const blankSaleItemId = lineRows[1]?.id != null ? Number(lineRows[1].id) : null;
    check("sale_line1_huid_saved", lineRows[0]?.huid === "AB12CD", `got=${lineRows[0]?.huid}`);
    check("sale_line2_huid_blank", lineRows[1]?.huid == null || lineRows[1]?.huid === "", `got=${lineRows[1]?.huid}`);
    check("sale_line_ids_present", Number.isFinite(huidSaleItemId) && Number.isFinite(blankSaleItemId));

    const { rows: prodHuid } = await pool.query("SELECT huid FROM products WHERE id = $1", [product1]);
    check("product_huid_from_bill", prodHuid[0]?.huid === "AB12CD");

    // Edit product HUID after sale — historical sale line must stay AB12CD
    const patchProd = await api(apiBase, `/products/${product1}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ huid: "ZZ99YY" }),
    });
    check("product_huid_updated", patchProd.status === 200 && patchProd.body?.huid === "ZZ99YY");
    const lineSnap = await pool.query(
      "SELECT huid FROM sale_items WHERE sale_id = $1 AND product_id = $2",
      [saleId, product1],
    );
    check("sale_line_huid_immutable", lineSnap.rows[0]?.huid === "AB12CD", `got=${lineSnap.rows[0]?.huid}`);

    // Invoice reprint uses sale-line HUID + city (not address, not new product HUID)
    const getSale = await api(apiBase, `/sales/${saleId}`, owner.cookie);
    check("get_sale", getSale.status === 200);
    const snap = invoiceFromSavedSale(getSale.body, {
      name: getSale.body.customerName,
      mobile: getSale.body.customerMobile,
      city: getSale.body.customerCity,
      address: getSale.body.customerAddress,
      id: getSale.body.customerId,
    }, "en");
    globalThis.window = globalThis.window ?? { location: { origin: "http://127.0.0.1" } };
    const html = buildInvoiceHtml(snap, "en");
    check("invoice_city", html.includes("Veraval") && html.includes("City"));
    check("invoice_no_address_fallback", !html.includes("ShouldNotAppearOnInvoice"));
    // Option C invoice HTML: label "HUID:" then numbered lines like "1: AB12CD" (not "HUID AB12CD").
    check(
      "invoice_huid_snapshot",
      html.includes("HUID:")
        && html.includes("AB12CD")
        && html.includes('data-invoice-field="line-huids"')
        && /<div class="inv-huid-line">\s*1:\s*AB12CD/.test(html),
      "expected Option C HUID block with immutable AB12CD",
    );
    check("invoice_not_new_product_huid", !html.includes("ZZ99YY"));
    check(
      "invoice_blank_line_no_fake_huid",
      !/<div class="inv-huid-line">[^<]*ZZ/.test(html),
    );

    // --- Custom order later + link-sale ---
    const orderRes = await api(apiBase, "/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: customerA,
        description: e2eName(`Custom order ${RUN}`),
        purity: "22K",
      }),
    });
    check("create_order_after_bill", orderRes.status === 201 && orderRes.body?.saleId == null);
    const orderId = orderRes.body?.id;
    if (orderId) fixtures.orders.push(orderId);

    const workerLink = await api(apiBase, `/custom-orders/${orderId}/link-sale`, worker.cookie, {
      method: "POST",
      body: JSON.stringify({ saleId }),
    });
    check("worker_link_denied", workerLink.status === 403 || workerLink.status === 401, `status=${workerLink.status}`);

    const badCustomerOrder = await api(apiBase, "/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: customerB,
        description: e2eName(`Wrong customer order ${RUN}`),
      }),
    });
    const badOrderId = badCustomerOrder.body?.id;
    if (badOrderId) fixtures.orders.push(badOrderId);
    const mismatch = await api(apiBase, `/custom-orders/${badOrderId}/link-sale`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ saleId }),
    });
    check("link_customer_mismatch", mismatch.status === 409, `status=${mismatch.status} ${mismatch.body?.error ?? ""}`);

    // Multi-line sale: omitting saleItemId must 409 while multiple unlinked lines remain.
    const linkOmitItemId = await api(apiBase, `/custom-orders/${orderId}/link-sale`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ saleId }),
    });
    check(
      "link_omitted_sale_item_id_when_multiple",
      linkOmitItemId.status === 409
        && String(linkOmitItemId.body?.error ?? "").includes("saleItemId is required"),
      `status=${linkOmitItemId.status} error=${linkOmitItemId.body?.error ?? ""}`,
    );

    const linkOk = await api(apiBase, `/custom-orders/${orderId}/link-sale`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ saleId, saleItemId: huidSaleItemId }),
    });
    check(
      "link_sale_ok",
      linkOk.status === 200 && linkOk.body?.saleId === saleId && linkOk.body?.status === "fulfilled",
      `status=${linkOk.status} saleId=${linkOk.body?.saleId} orderStatus=${linkOk.body?.status} err=${linkOk.body?.error ?? ""}`,
    );

    const dupLink = await api(apiBase, `/custom-orders/${orderId}/link-sale`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ saleId, saleItemId: huidSaleItemId }),
    });
    check("duplicate_link_blocked", dupLink.status === 409, `status=${dupLink.status}`);

    const otherOrder = await api(apiBase, "/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: customerA,
        description: e2eName(`Conflicting order ${RUN}`),
      }),
    });
    const otherOrderId = otherOrder.body?.id;
    if (otherOrderId) fixtures.orders.push(otherOrderId);
    // HUID line already claimed — reusing that saleItemId on another order must 409.
    const conflict = await api(apiBase, `/custom-orders/${otherOrderId}/link-sale`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ saleId, saleItemId: huidSaleItemId }),
    });
    check(
      "second_order_blocked_when_no_free_sale_item",
      conflict.status === 409,
      `status=${conflict.status} error=${conflict.body?.error ?? ""}`,
    );

    const missingSale = await api(apiBase, `/custom-orders/${otherOrderId}/link-sale`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ saleId: 99999999 }),
    });
    check("missing_sale_404", missingSale.status === 404, `status=${missingSale.status}`);

    const badBody = await api(apiBase, `/custom-orders/${otherOrderId}/link-sale`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({}),
    });
    check("missing_saleId_400", badBody.status === 400, `status=${badBody.status}`);

    // Order-first then bill (existing path still works)
    const orderFirst = await api(apiBase, "/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId: customerA,
        description: e2eName(`Order first ${RUN}`),
      }),
    });
    const orderFirstId = orderFirst.body?.id;
    if (orderFirstId) fixtures.orders.push(orderFirstId);
    const readyPatch = await api(apiBase, `/custom-orders/${orderFirstId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "in_progress" }),
    });
    check("order_first_to_in_progress", readyPatch.status === 200, `status=${readyPatch.status}`);
    const readyPatch2 = await api(apiBase, `/custom-orders/${orderFirstId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "ready" }),
    });
    check("order_first_to_ready", readyPatch2.status === 200 && readyPatch2.body?.status === "ready", `status=${readyPatch2.status} body=${readyPatch2.body?.status}`);
    const prod3 = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("OrderFirst Prod"),
        category: "rings",
        weight: "3",
        purity: "22K",
        metal_type: "gold",
        origin_type: "bill_only",
        quantity: 1,
      }),
    });
    check("create_product_3", prod3.status === 201, `status=${prod3.status}`);
    const product3 = prod3.body?.id;
    if (product3) fixtures.products.push(product3);
    const item3 = saleLine(product3);
    const sale2 = await api(apiBase, "/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: randomUUID(),
        customerId: customerA,
        saleDate: new Date().toISOString().split("T")[0],
        totalAmount: item3.lineTotal,
        advancePaid: item3.lineTotal,
        paymentMethod: "cash",
        metalRate: 6000,
        gstAmount: item3.gstAmount,
        items: [item3],
        customOrderId: orderFirstId,
      }),
    });
    check(
      "order_first_sale_link",
      sale2.status === 201,
      `status=${sale2.status} err=${sale2.body?.error ?? JSON.stringify(sale2.body)}`,
    );
    if (sale2.body?.id) fixtures.sales.push(sale2.body.id);
    const getOrderFirst = await api(apiBase, `/custom-orders/${orderFirstId}`, owner.cookie);
    check(
      "order_first_fulfilled",
      getOrderFirst.body?.status === "fulfilled" && getOrderFirst.body?.saleId === sale2.body?.id,
      `status=${getOrderFirst.body?.status} saleId=${getOrderFirst.body?.saleId}`,
    );

    // Invalid HUID rejected (new product so stock/qty not consumed by prior sale)
    const prodBad = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Bad HUID Prod"),
        category: "rings",
        weight: "1",
        purity: "22K",
        metal_type: "gold",
        origin_type: "bill_only",
        quantity: 1,
      }),
    });
    if (prodBad.body?.id) fixtures.products.push(prodBad.body.id);
    const badItem = saleLine(prodBad.body?.id, 6000, { huid: "BAD HUID!!" });
    const badHuid = await api(apiBase, "/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: randomUUID(),
        customerId: customerA,
        saleDate: new Date().toISOString().split("T")[0],
        totalAmount: badItem.lineTotal,
        advancePaid: badItem.lineTotal,
        paymentMethod: "cash",
        metalRate: 6000,
        gstAmount: badItem.gstAmount,
        items: [badItem],
      }),
    });
    check("invalid_huid_rejected", badHuid.status === 400, `status=${badHuid.status}`);
  } finally {
    if (apiPid) {
      try {
        await stopIsolatedVerifyApi(apiPid);
      } catch (e) {
        console.warn("stop_api_warn", e?.message ?? e);
      }
    }
    try {
      const removed = await cleanupRunFixtures(pool, fixtures);
      console.log(
        `cleanup: customers=${removed.customerIds.length} products=${removed.productIds.length} sales=${removed.saleIds.length} orders=${removed.orderIds.length}`,
      );
    } catch (e) {
      console.error("CLEANUP_FAILED (fixtures may remain):", e?.message ?? e);
      failed += 1;
    }
    await pool.end().catch(() => undefined);
  }

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll link-sale / HUID / city isolated checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
