/**
 * E2E: void incorrect bill → rebill same customer / same product / same HUID.
 * gemstone_bizref_verify @ localhost only. Never touches production / Sale #938.
 *
 *   node --experimental-strip-types scripts/test-huid-void-rebill-e2e.mjs --require-isolated-clone
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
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
import { E2E_PREFIX, OWNER_MOBILE, OWNER_PIN, e2eName, e2eMobile, e2eBarcode } from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");

const TEST_PORT = 8087;
const HUID = `VR${String(Date.now()).slice(-6)}`;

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
  const net = 5;
  const metal = net * rate;
  const making = 200;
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
    makingChargeValue: 200,
    makingChargeAmount: making,
    taxableValue: taxable,
    gstAmount: gst,
    lineTotal,
    ...extra,
  };
}

async function cleanup(pool, fixtures) {
  const owned = `${E2E_PREFIX} `;
  const customerIds = [...new Set(fixtures.customers.filter(Boolean).map(Number))];
  const productIds = [...new Set(fixtures.products.filter(Boolean).map(Number))];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: named } = await client.query(
      `SELECT id, name FROM customers WHERE id = ANY($1::int[])
       UNION ALL
       SELECT id, name FROM products WHERE id = ANY($2::int[])`,
      [customerIds, productIds],
    );
    for (const r of named) {
      if (!String(r.name ?? "").startsWith(owned)) {
        throw new Error(`refusing cleanup of non-E2E row ${r.id} (${r.name})`);
      }
    }
    const { rows: sales } = await client.query(
      "SELECT id FROM sales WHERE customer_id = ANY($1::int[])",
      [customerIds],
    );
    const saleIds = sales.map((r) => r.id);
    if (saleIds.length) {
      await client.query("DELETE FROM payments WHERE sale_id = ANY($1::int[])", [saleIds]);
      await client.query("DELETE FROM sale_items WHERE sale_id = ANY($1::int[])", [saleIds]);
      await client.query(
        "DELETE FROM stock_movements WHERE entity_type = 'sale' AND entity_id = ANY($1::int[])",
        [saleIds],
      );
      await client.query("DELETE FROM sales WHERE id = ANY($1::int[])", [saleIds]);
    }
    await client.query(
      "DELETE FROM stock_movements WHERE product_id = ANY($1::int[])",
      [productIds],
    );
    await client.query(
      "DELETE FROM stock_adjustments WHERE product_id = ANY($1::int[])",
      [productIds],
    );
    await client.query(
      "DELETE FROM opening_stock_records WHERE product_id = ANY($1::int[])",
      [productIds],
    );
    await client.query("DELETE FROM product_images WHERE product_id = ANY($1::int[])", [productIds]);
    await client.query("DELETE FROM products WHERE id = ANY($1::int[])", [productIds]);
    await client.query("DELETE FROM customers WHERE id = ANY($1::int[])", [customerIds]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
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
  const fixtures = { customers: [], products: [], sales: [] };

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
    await pool.end().catch(() => undefined);
    console.error("ABORT: database identity mismatch — no writes");
    process.exit(1);
  }

  try {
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

    const cust = await api(apiBase, "/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("VoidRebill Cust"),
        mobile: e2eMobile("9"),
        city: "Veraval",
      }),
    });
    check("create_customer", cust.status === 201);
    const customerId = cust.body?.id;
    if (customerId) fixtures.customers.push(customerId);

    // Inventory HUID piece (not bill_only) so void restores stock and retains catalogue HUID.
    const prod = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("VoidRebill Ring"),
        category: "rings",
        weight: "5.0",
        purity: "22K",
        metal_type: "gold",
        huid: HUID,
        barcode: e2eBarcode("vr-ring"),
        quantity: 0,
      }),
    });
    check("create_product", prod.status === 201, `status=${prod.status} err=${prod.body?.error ?? ""}`);
    const productId = prod.body?.id;
    if (productId) fixtures.products.push(productId);

    // HUID catalogue create already stocks qty=1 via applyProductQuantityChange.
    const { rows: beforeSaleProd } = await pool.query(
      "SELECT quantity, status, upper(btrim(huid)) AS huid FROM products WHERE id = $1",
      [productId],
    );
    if (Number(beforeSaleProd[0]?.quantity) !== 1) {
      const stock = await api(apiBase, "/opening-stock", owner.cookie, {
        method: "POST",
        body: JSON.stringify({
          productId,
          quantity: 1,
          expectedQuantity: Number(beforeSaleProd[0]?.quantity ?? 0),
          reason: "E2E void-rebill opening stock",
        }),
      });
      check("stock_product_fallback", stock.status === 200 || stock.status === 201, `status=${stock.status} err=${stock.body?.error ?? ""}`);
    } else {
      check("stock_product_from_huid_create", true);
    }

    const { rows: readyProd } = await pool.query(
      "SELECT quantity, status, upper(btrim(huid)) AS huid FROM products WHERE id = $1",
      [productId],
    );
    check(
      "product_ready_with_huid",
      Number(readyProd[0]?.quantity) === 1
        && readyProd[0]?.huid === HUID.toUpperCase(),
      JSON.stringify(readyProd[0]),
    );

    const line = saleLine(productId, 6000, { huid: HUID });
    const sale1 = await api(apiBase, "/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: randomUUID(),
        customerId,
        saleDate: new Date().toISOString().split("T")[0],
        totalAmount: line.lineTotal,
        advancePaid: line.lineTotal,
        paymentMethod: "cash",
        metalRate: 6000,
        gstAmount: line.gstAmount,
        items: [line],
      }),
    });
    check("original_sale", sale1.status === 201, `status=${sale1.status} err=${sale1.body?.error ?? ""}`);
    const sale1Id = sale1.body?.id;
    if (sale1Id) fixtures.sales.push(sale1Id);

    const { rows: sale1Items } = await pool.query(
      "SELECT id, huid FROM sale_items WHERE sale_id = $1",
      [sale1Id],
    );
    check("original_line_huid", sale1Items[0]?.huid === HUID.toUpperCase(), `got=${sale1Items[0]?.huid}`);

    const { rows: afterSaleProd } = await pool.query(
      "SELECT quantity, status, upper(btrim(huid)) AS huid FROM products WHERE id = $1",
      [productId],
    );
    check(
      "after_sale_sold",
      Number(afterSaleProd[0]?.quantity) === 0 && afterSaleProd[0]?.huid === HUID.toUpperCase(),
      JSON.stringify(afterSaleProd[0]),
    );

    // Active ownership: HUID must still be blocked for a different product while sale1 is live.
    const other = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Other Piece"),
        category: "rings",
        weight: "4.0",
        purity: "22K",
        metal_type: "gold",
        huid: HUID,
        barcode: e2eBarcode("vr-other"),
        quantity: 0,
      }),
    });
    check(
      "duplicate_active_huid_blocked_while_sale_open",
      other.status === 409 || String(other.body?.error ?? "").toLowerCase().includes("huid"),
      `status=${other.status} err=${other.body?.error ?? ""}`,
    );
    if (other.status === 201 && other.body?.id) fixtures.products.push(other.body.id);

    const void1 = await api(apiBase, `/sales/${sale1Id}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "E2E incorrect bill — void for rebill" }),
    });
    check("void_original", void1.status === 200 && void1.body?.status === "voided", `status=${void1.status}`);

    const { rows: voidedSale } = await pool.query(
      "SELECT status, voided_at IS NOT NULL AS has_voided_at, invoice_number FROM sales WHERE id = $1",
      [sale1Id],
    );
    check(
      "voided_sale_history_intact",
      voidedSale[0]?.status === "voided" && voidedSale[0]?.has_voided_at === true,
      JSON.stringify(voidedSale[0]),
    );
    const invoiceBefore = voidedSale[0]?.invoice_number ?? sale1.body?.invoiceNumber ?? null;

    const { rows: voidedItems } = await pool.query(
      "SELECT huid FROM sale_items WHERE sale_id = $1",
      [sale1Id],
    );
    check("voided_line_huid_unchanged", voidedItems[0]?.huid === HUID.toUpperCase(), `got=${voidedItems[0]?.huid}`);

    const { rows: afterVoidProd } = await pool.query(
      "SELECT quantity, status, upper(btrim(huid)) AS huid FROM products WHERE id = $1",
      [productId],
    );
    check(
      "restored_inventory_releases_huid",
      Number(afterVoidProd[0]?.quantity) === 1
        && afterVoidProd[0]?.status !== "sold"
        && (afterVoidProd[0]?.huid == null || afterVoidProd[0]?.huid === ""),
      JSON.stringify(afterVoidProd[0]),
    );

    // Corrected bill: same customer, same product, same HUID.
    const line2 = saleLine(productId, 6100, { huid: HUID });
    const sale2 = await api(apiBase, "/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: randomUUID(),
        customerId,
        saleDate: new Date().toISOString().split("T")[0],
        totalAmount: line2.lineTotal,
        advancePaid: line2.lineTotal,
        paymentMethod: "cash",
        metalRate: 6100,
        gstAmount: line2.gstAmount,
        items: [line2],
      }),
    });
    check(
      "replacement_sale_same_huid",
      sale2.status === 201,
      `status=${sale2.status} err=${sale2.body?.error ?? ""}`,
    );
    const sale2Id = sale2.body?.id;
    if (sale2Id) fixtures.sales.push(sale2Id);

    const { rows: sale2Items } = await pool.query(
      "SELECT huid FROM sale_items WHERE sale_id = $1",
      [sale2Id],
    );
    check("replacement_line_huid", sale2Items[0]?.huid === HUID.toUpperCase(), `got=${sale2Items[0]?.huid}`);

    const { rows: histSale } = await pool.query(
      "SELECT status, invoice_number FROM sales WHERE id = $1",
      [sale1Id],
    );
    check(
      "original_voided_invoice_unchanged",
      histSale[0]?.status === "voided"
        && String(histSale[0]?.invoice_number ?? "") === String(invoiceBefore ?? histSale[0]?.invoice_number ?? ""),
      JSON.stringify(histSale[0]),
    );
    const { rows: histItems } = await pool.query(
      "SELECT huid FROM sale_items WHERE sale_id = $1",
      [sale1Id],
    );
    check("original_voided_line_huid_still_present", histItems[0]?.huid === HUID.toUpperCase());

    const { rows: activeOwners } = await pool.query(
      `SELECT s.id
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE upper(btrim(si.huid)) = $1
         AND s.status <> 'voided'
         AND s.voided_at IS NULL`,
      [HUID.toUpperCase()],
    );
    check(
      "only_replacement_sale_active_for_huid",
      activeOwners.length === 1 && Number(activeOwners[0].id) === Number(sale2Id),
      JSON.stringify(activeOwners),
    );

    // Another in-stock product still cannot take the HUID while replacement sale is active
    // (sale owns it; product qty may be 0 after second sale).
    const clash = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Clash Piece"),
        category: "rings",
        weight: "3.0",
        purity: "22K",
        metal_type: "gold",
        huid: HUID,
        barcode: e2eBarcode("vr-clash"),
        quantity: 0,
      }),
    });
    check(
      "active_sale_still_blocks_other_product",
      clash.status === 409 || String(clash.body?.error ?? "").toLowerCase().includes("huid"),
      `status=${clash.status} err=${clash.body?.error ?? ""}`,
    );
    if (clash.status === 201 && clash.body?.id) fixtures.products.push(clash.body.id);

    const dupVoid = await api(apiBase, `/sales/${sale1Id}/void`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "repeat void must fail" }),
    });
    check("repeat_void_rejected", dupVoid.status === 409, `status=${dupVoid.status}`);
  } catch (err) {
    console.error("E2E error:", err?.message ?? err);
    failed += 1;
  } finally {
    try {
      await cleanup(pool, fixtures);
    } catch (err) {
      console.error("cleanup error:", err?.message ?? err);
      failed += 1;
    }
    if (apiPid) {
      try {
        stopIsolatedVerifyApi(apiPid);
      } catch {
        /* already stopped */
      }
    }
    await pool.end().catch(() => undefined);
  }

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll HUID void→rebill E2E checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
