/**
 * Final local integration verification for phases 1–4.
 * gemstone_bizref_verify @ localhost only. Never touches production / Sale #938.
 *
 *   node --experimental-strip-types scripts/test-final-integration-verify.mjs --require-isolated-clone
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { ensureE2eOwnerOnPool } from "./ensure-e2e-owner-bizref-verify.mjs";
import {
  assertLocalBizrefDatabaseUrl,
  connectionStringForLocalPool,
  isLocalLoopbackServerAddr,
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
import { OWNER_MOBILE, OWNER_PIN, e2eName, e2eMobile, e2eBarcode } from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");

const TEST_PORT = 8089;
const HUID_A = `FI${String(Date.now()).slice(-6)}A`;
const HUID_B = `FI${String(Date.now()).slice(-6)}B`;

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

function saleLine(productId, rate, making, extras = {}) {
  const net = 4;
  const metal = net * rate;
  const taxable = metal + making;
  const gst = Math.round(taxable * 0.03 * 100) / 100;
  const lineTotal = Math.round((taxable + gst) * 100) / 100;
  return {
    productId,
    pcs: 1,
    netWeight: String(net),
    grossWeight: String(net),
    metalRate: rate,
    metalValue: metal,
    makingChargeType: "fixed",
    makingChargeValue: making,
    makingChargeAmount: making,
    taxableValue: taxable,
    gstAmount: gst,
    lineTotal,
    ...extras,
  };
}

async function cleanup(pool, fixtures) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const saleIds = fixtures.sales;
    const productIds = fixtures.products;
    const customerIds = fixtures.customers;
    const orderIds = fixtures.orders;
    if (saleIds.length) {
      await client.query("DELETE FROM payments WHERE sale_id = ANY($1::int[])", [saleIds]);
      await client.query("DELETE FROM sale_items WHERE sale_id = ANY($1::int[])", [saleIds]);
      await client.query(
        "UPDATE custom_orders SET sale_id = NULL, replacement_sale_id = NULL WHERE sale_id = ANY($1::int[]) OR replacement_sale_id = ANY($1::int[])",
        [saleIds],
      );
      await client.query(
        "DELETE FROM stock_movements WHERE entity_type = 'sale' AND entity_id = ANY($1::int[])",
        [saleIds],
      ).catch(() => {});
      // historical_bills uses bill_number (legacy SALE-######), not sale_id FK
      for (const sid of saleIds) {
        const billNum = `SALE-${String(sid).padStart(6, "0")}`;
        await client.query("DELETE FROM historical_bills WHERE bill_number = $1", [billNum]).catch(() => {});
      }
      await client.query("DELETE FROM sales WHERE id = ANY($1::int[])", [saleIds]);
    }
    if (orderIds.length) {
      await client.query("DELETE FROM custom_orders WHERE id = ANY($1::int[])", [orderIds]);
    }
    if (productIds.length) {
      await client.query("DELETE FROM stock_movements WHERE product_id = ANY($1::int[])", [productIds]).catch(() => {});
      await client.query("DELETE FROM stock_adjustments WHERE product_id = ANY($1::int[])", [productIds]).catch(() => {});
      await client.query("DELETE FROM opening_stock_records WHERE product_id = ANY($1::int[])", [productIds]).catch(() => {});
      await client.query("DELETE FROM product_images WHERE product_id = ANY($1::int[])", [productIds]).catch(() => {});
      await client.query("DELETE FROM products WHERE id = ANY($1::int[])", [productIds]);
    }
    if (customerIds.length) {
      await client.query("DELETE FROM customers WHERE id = ANY($1::int[])", [customerIds]);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

function runInitSchemaOnce() {
  const apiRoot = path.join(root, "artifacts", "api-server");
  execFileSync(process.execPath, [path.join(apiRoot, "scripts", "run-init-schema-once.mjs")], {
    cwd: apiRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      GEMSTONE_LOCAL_API: "1",
      DATABASE_URL: process.env.DATABASE_URL,
      NODE_ENV: "development",
    },
  });
}

async function verifySchema(pool) {
  const { rows: cols } = await pool.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_name = 'sale_items' AND column_name = 'custom_order_id'
  `);
  check("schema_sale_items_custom_order_id", cols.length === 1);

  const { rows: idx } = await pool.query(`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE tablename IN ('custom_orders', 'sale_items')
      AND (
        indexname LIKE '%sale_id%'
        OR indexname LIKE '%replacement_sale_id%'
        OR indexname LIKE '%custom_order_id%'
      )
    ORDER BY indexname
  `);
  const names = idx.map((r) => r.indexname);
  check("schema_old_sale_unique_gone", !names.includes("custom_orders_sale_id_unique"));
  check(
    "schema_old_replacement_unique_gone",
    !names.includes("custom_orders_replacement_sale_id_unique"),
  );
  check("schema_sale_id_lookup_idx", names.includes("custom_orders_sale_id_idx"));
  check(
    "schema_replacement_lookup_idx",
    names.includes("custom_orders_replacement_sale_id_idx"),
  );
  check("schema_sale_items_co_idx", names.includes("sale_items_custom_order_id_idx"));

  const uniqueDefs = idx.filter((r) => /UNIQUE/i.test(r.indexdef));
  check(
    "schema_no_unique_on_sale_id_or_replacement",
    !uniqueDefs.some((r) =>
      r.indexname === "custom_orders_sale_id_idx"
      || r.indexname === "custom_orders_replacement_sale_id_idx"
      || r.indexname === "custom_orders_sale_id_unique"
      || r.indexname === "custom_orders_replacement_sale_id_unique",
    ),
  );
}

async function main() {
  parseRequireIsolatedClone();
  loadLocalBizrefEnv(root);

  // Sibling .env.local fallback (never print values)
  if (!process.env.PGPASSWORD?.trim() && !process.env.GEMSTONE_LOCAL_PGPASSWORD?.trim()) {
    loadLocalBizrefEnv(path.join(root, "..", "Gemstone-Manager-wt-inventory-upgrade"));
  }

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
    process.env.DATABASE_URL = connectionString;
    process.env.GEMSTONE_LOCAL_API = "1";
  } catch (err) {
    console.error("SKIP/BLOCKED: isolated local DB not configured:", err?.message ?? err);
    process.exit(2);
  }

  const pool = new pg.Pool({ connectionString, max: 8 });
  let apiPid = null;
  let apiBase = null;
  const fixtures = { customers: [], products: [], sales: [], orders: [] };

  try {
    const { rows: dbRow } = await pool.query(
      "SELECT current_database() AS db, inet_server_addr()::text AS addr",
    );
    const dbName = dbRow[0]?.db;
    const serverAddr = String(dbRow[0]?.addr ?? "");
    check(
      "db_isolated",
      dbName === LOCAL_BIZREF_DB_NAME && isLocalLoopbackServerAddr(serverAddr),
      `${dbName} @ ${serverAddr || "socket"}`,
    );
    if (dbName !== LOCAL_BIZREF_DB_NAME || !isLocalLoopbackServerAddr(serverAddr)) {
      throw new Error("database identity mismatch");
    }

    console.log("\n--- schema apply (pass 1) ---");
    runInitSchemaOnce();
    console.log("--- schema apply (pass 2 / idempotent) ---");
    runInitSchemaOnce();
    await verifySchema(pool);

    const spawned = await spawnIsolatedVerifyApi(TEST_PORT);
    apiPid = spawned.pid;
    apiBase = spawned.baseUrl;
    const health = (await fetchApiHealthz(apiBase)).body;
    check("api_healthz_verify_db", health?.database === LOCAL_BIZREF_DB_NAME, `database=${health?.database ?? "?"}`);
    if (health?.database !== LOCAL_BIZREF_DB_NAME) throw new Error("API database identity mismatch");

    await ensureE2eOwnerOnPool(pool);
    const owner = await login(apiBase, OWNER_MOBILE, OWNER_PIN);
    check("owner_login", owner.status === 200 && !!owner.cookie);
    if (!owner.cookie) throw new Error("owner login failed");

    // --- Multiple custom orders same customer ---
    const cust = await api(apiBase, "/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("FinalInt Cust"),
        mobile: e2eMobile("8"),
        city: "Veraval",
      }),
    });
    check("create_customer", cust.status === 201);
    const customerId = cust.body?.id;
    if (customerId) fixtures.customers.push(customerId);

    const orderPayload = (desc) => ({
      customerId,
      description: desc,
      category: "rings",
      metalType: "gold",
      purity: "22K",
      grossWeight: "4",
      netWeight: "4",
      makingChargeType: "fixed",
      makingChargeValue: "200",
    });

    const o1 = await api(apiBase, "/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify(orderPayload(e2eName("Draft Ring"))),
    });
    const o2 = await api(apiBase, "/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify(orderPayload(e2eName("Draft Bangle"))),
    });
    check("create_two_orders_same_customer", o1.status === 201 && o2.status === 201);
    const order1Id = o1.body?.id;
    const order2Id = o2.body?.id;
    if (order1Id) fixtures.orders.push(order1Id);
    if (order2Id) fixtures.orders.push(order2Id);

    // Edit eligible draft
    const patch1 = await api(apiBase, `/custom-orders/${order1Id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ description: e2eName("Draft Ring Edited"), status: "bill_draft" }),
    });
    check("edit_owner_draft", patch1.status === 200 && String(patch1.body?.description ?? "").includes("Edited"));

    // Delete a third disposable draft
    const o3 = await api(apiBase, "/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify(orderPayload(e2eName("To Delete"))),
    });
    const order3Id = o3.body?.id;
    const del3 = await api(apiBase, `/custom-orders/${order3Id}`, owner.cookie, { method: "DELETE" });
    check("delete_owner_draft", del3.status === 200 || del3.status === 204);
    if (order3Id && del3.status !== 200 && del3.status !== 204) fixtures.orders.push(order3Id);

    // Billable search finds both open orders
    const billable = await api(
      apiBase,
      `/custom-orders?billableOnly=1&customerId=${customerId}`,
      owner.cookie,
    );
    const billableIds = (billable.body ?? []).map((r) => r.id);
    check(
      "billable_lists_both_orders",
      billable.status === 200 && billableIds.includes(order1Id) && billableIds.includes(order2Id),
    );

    // Create two bill_only products with independent HUIDs / descriptions
    const p1 = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Cust Item A"),
        category: "rings",
        weight: "4.0",
        purity: "22K",
        quantity: 1,
        origin_type: "bill_only",
        metal_type: "gold",
        huid: HUID_A,
        barcode: e2eBarcode("A"),
      }),
    });
    const p2 = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Cust Item B"),
        category: "bangles",
        weight: "4.0",
        purity: "22K",
        quantity: 1,
        origin_type: "bill_only",
        metal_type: "gold",
        huid: HUID_B,
        barcode: e2eBarcode("B"),
      }),
    });
    check(
      "create_two_customised_products",
      p1.status === 201 && p2.status === 201,
      `p1=${p1.status}/${p1.body?.error ?? ""} p2=${p2.status}/${p2.body?.error ?? ""}`,
    );
    const product1Id = p1.body?.id;
    const product2Id = p2.body?.id;
    if (product1Id) fixtures.products.push(product1Id);
    if (product2Id) fixtures.products.push(product2Id);

    await api(apiBase, `/custom-orders/${order1Id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ productId: product1Id, status: "bill_draft" }),
    });
    await api(apiBase, `/custom-orders/${order2Id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ productId: product2Id, status: "bill_draft" }),
    });

    // Failed billing: duplicate HUID within bill — orders stay open (HUID checked before money)
    const badSale = await api(apiBase, "/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: randomUUID(),
        customerId,
        saleDate: new Date().toISOString().split("T")[0],
        totalAmount: 999999,
        advancePaid: 0,
        paymentMethod: "cash",
        invoiceBook: "gold",
        customOrderIds: [order1Id, order2Id],
        items: [
          { ...saleLine(product1Id, 6000, 200, { huid: HUID_A, customOrderId: order1Id, description: "A" }), metalType: "gold" },
          { ...saleLine(product2Id, 6500, 300, { huid: HUID_A, customOrderId: order2Id, description: "B" }), metalType: "gold" },
        ],
      }),
    });
    const badErr = String(badSale.body?.error ?? "");
    check(
      "failed_billing_dup_huid_rejected",
      badSale.status === 400 && /Duplicate HUID/i.test(badErr),
      `status=${badSale.status} err=${badErr}`,
    );

    const o1AfterFail = await api(apiBase, `/custom-orders/${order1Id}`, owner.cookie);
    const o2AfterFail = await api(apiBase, `/custom-orders/${order2Id}`, owner.cookie);
    check(
      "failed_billing_orders_still_open",
      o1AfterFail.body?.saleId == null
        && o2AfterFail.body?.saleId == null
        && o1AfterFail.body?.status !== "fulfilled"
        && o2AfterFail.body?.status !== "fulfilled",
    );

    // Active ownership: invent a product that already owns HUID_A and try another product create
    const clash = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Clash HUID"),
        category: "rings",
        weight: "3.0",
        purity: "22K",
        quantity: 1,
        origin_type: "bill_only",
        metal_type: "gold",
        huid: HUID_A,
        barcode: e2eBarcode("C"),
      }),
    });
    check(
      "duplicate_active_huid_blocked",
      clash.status === 409 || clash.status === 400,
      `status=${clash.status} err=${clash.body?.error ?? ""}`,
    );
    if (clash.body?.id) fixtures.products.push(clash.body.id);

    // Successful multi-item / multi-order sale
    const line1 = { ...saleLine(product1Id, 6000, 200, { huid: HUID_A, customOrderId: order1Id, description: e2eName("Cust Item A") }), metalType: "gold" };
    const line2 = { ...saleLine(product2Id, 6500, 300, { huid: HUID_B, customOrderId: order2Id, description: e2eName("Cust Item B") }), metalType: "gold" };
    const total = Math.round((line1.lineTotal + line2.lineTotal) * 100) / 100;
    const gst = Math.round((line1.gstAmount + line2.gstAmount) * 100) / 100;

    const sale = await api(apiBase, "/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: randomUUID(),
        customerId,
        saleDate: new Date().toISOString().split("T")[0],
        totalAmount: total,
        advancePaid: 0,
        paymentMethod: "cash",
        gstAmount: gst,
        invoiceBook: "gold",
        customOrderIds: [order1Id, order2Id],
        items: [line1, line2],
      }),
    });
    check("multi_customised_sale_created", sale.status === 201, `status=${sale.status} err=${sale.body?.error ?? ""}`);
    const saleId = sale.body?.id;
    if (saleId) fixtures.sales.push(saleId);

    const saleDetail = await api(apiBase, `/sales/${saleId}`, owner.cookie);
    const items = saleDetail.body?.items ?? [];
    check("sale_has_two_items", items.length === 2, `count=${items.length}`);
    check(
      "item_links_order_1",
      items.some((it) => Number(it.customOrderId ?? it.custom_order_id) === order1Id && Number(it.productId) === product1Id),
    );
    check(
      "item_links_order_2",
      items.some((it) => Number(it.customOrderId ?? it.custom_order_id) === order2Id && Number(it.productId) === product2Id),
    );
    check(
      "item_huids_preserved",
      items.some((it) => String(it.huid).toUpperCase() === HUID_A)
        && items.some((it) => String(it.huid).toUpperCase() === HUID_B),
    );
    check(
      "item_descriptions_independent",
      items.some((it) => String(it.description ?? it.productName ?? "").includes("Item A"))
        && items.some((it) => String(it.description ?? it.productName ?? "").includes("Item B")),
    );

    const o1Done = await api(apiBase, `/custom-orders/${order1Id}`, owner.cookie);
    const o2Done = await api(apiBase, `/custom-orders/${order2Id}`, owner.cookie);
    check(
      "both_orders_fulfilled_same_sale",
      o1Done.body?.status === "fulfilled"
        && o2Done.body?.status === "fulfilled"
        && Number(o1Done.body?.saleId) === saleId
        && Number(o2Done.body?.saleId) === saleId,
    );

    // Pending payments / receivables exclude nothing yet (unpaid active sale)
    const pendingBefore = await api(apiBase, "/dashboard/pending-payments", owner.cookie);
    check(
      "active_sale_in_pending",
      Array.isArray(pendingBefore.body) && pendingBefore.body.some((s) => s.id === saleId),
    );

    // Void sale
    const voided = await api(apiBase, `/sales/${saleId}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "final-integration-void" }),
    });
    check("void_sale", voided.status === 200, `status=${voided.status}`);

    const afterVoid = await api(apiBase, `/sales/${saleId}`, owner.cookie);
    check(
      "voided_sale_historical",
      afterVoid.body?.status === "voided"
        && Number(afterVoid.body?.totalAmount) === Number(sale.body?.totalAmount),
    );
    const voidItems = afterVoid.body?.items ?? [];
    check(
      "voided_preserves_item_huids",
      voidItems.some((it) => String(it.huid).toUpperCase() === HUID_A)
        && voidItems.some((it) => String(it.huid).toUpperCase() === HUID_B),
    );

    const pendingAfter = await api(apiBase, "/dashboard/pending-payments", owner.cookie);
    check(
      "voided_excluded_from_pending",
      Array.isArray(pendingAfter.body) && !pendingAfter.body.some((s) => s.id === saleId),
    );
    const summary = await api(apiBase, "/dashboard/summary", owner.cookie);
    // Soft check: endpoint works; exact pendingAmount depends on other local data
    check("dashboard_summary_ok", summary.status === 200 && summary.body?.pendingAmount != null);

    // Standard inventory billing still works
    const inv = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Std Inv"),
        category: "rings",
        weight: "2.0",
        purity: "22K",
        quantity: 0,
        metal_type: "gold",
        barcode: e2eBarcode("S"),
      }),
    });
    check("standard_product_create", inv.status === 201, `status=${inv.status} err=${inv.body?.error ?? ""}`);
    if (inv.status === 201 && inv.body?.id) {
      const stock = await api(apiBase, "/opening-stock", owner.cookie, {
        method: "POST",
        body: JSON.stringify({
          productId: inv.body.id,
          quantity: 1,
          expectedQuantity: 0,
          reason: "final-integration opening stock",
          idempotencyKey: randomUUID(),
        }),
      });
      check("standard_opening_stock", stock.status === 200 || stock.status === 201, `status=${stock.status}`);
    } else {
      check("standard_opening_stock", false, "skipped — product create failed");
    }
    const invId = inv.body?.id;
    if (invId) fixtures.products.push(invId);
    const stdLine = { ...saleLine(invId, 5000, 100), metalType: "gold" };
    const stdSale = await api(apiBase, "/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: randomUUID(),
        customerId,
        saleDate: new Date().toISOString().split("T")[0],
        totalAmount: stdLine.lineTotal,
        advancePaid: stdLine.lineTotal,
        paymentMethod: "cash",
        gstAmount: stdLine.gstAmount,
        invoiceBook: "gold",
        items: [stdLine],
      }),
    });
    check("standard_jewellery_sale", stdSale.status === 201, `status=${stdSale.status} err=${stdSale.body?.error ?? ""}`);
    if (stdSale.body?.id) fixtures.sales.push(stdSale.body.id);
  } catch (err) {
    console.error("INTEGRATION ERROR:", err?.message ?? err);
    failed += 1;
  } finally {
    if (apiPid) {
      try {
        await stopIsolatedVerifyApi(apiPid);
      } catch {
        /* ignore */
      }
    }
    try {
      await cleanup(pool, fixtures);
      console.log("cleanup: removed final-integration fixtures");
    } catch (err) {
      console.error("cleanup failed:", err?.message ?? err);
      failed += 1;
    }
    await pool.end().catch(() => undefined);
  }

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll final integration verification checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
