/**
 * Instrumented concurrent idempotency probe — disposable gemstone_bizref_verify only.
 * Does not change application code. Records statuses, errors, ids, and key equality.
 *
 *   node --experimental-strip-types scripts/probe-idempotency-concurrent-verify.mjs --require-isolated-clone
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

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");

const TEST_PORT = 8091;

function log(label, value) {
  console.log(`${label}=${typeof value === "string" ? value : JSON.stringify(value)}`);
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

function salePayload(customerId, productId, idempotencyKey) {
  const net = 10;
  const rate = 6000;
  const metal = net * rate;
  const making = 500;
  const taxable = metal + making;
  const gst = Math.round(taxable * 0.03 * 100) / 100;
  const lineTotal = Math.round((taxable + gst) * 100) / 100;
  return {
    idempotencyKey,
    customerId,
    saleDate: new Date().toISOString().split("T")[0],
    totalAmount: lineTotal,
    advancePaid: lineTotal,
    paymentMethod: "cash",
    metalRate: rate,
    gstAmount: gst,
    items: [
      {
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
      },
    ],
  };
}

async function cleanup(pool, fixtures) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const saleIds = fixtures.sales.filter(Boolean);
    const productIds = fixtures.products.filter(Boolean);
    const customerIds = fixtures.customers.filter(Boolean);
    if (saleIds.length) {
      await client.query("DELETE FROM payments WHERE sale_id = ANY($1::int[])", [saleIds]);
      await client.query("DELETE FROM sale_items WHERE sale_id = ANY($1::int[])", [saleIds]);
      await client.query("DELETE FROM sales WHERE id = ANY($1::int[])", [saleIds]);
    }
    if (productIds.length) {
      await client.query("DELETE FROM product_images WHERE product_id = ANY($1::int[])", [productIds]);
      await client.query("DELETE FROM stock_movements WHERE product_id = ANY($1::int[])", [productIds]);
      await client.query("DELETE FROM opening_stock_records WHERE product_id = ANY($1::int[])", [productIds]);
      const { rows } = await client.query(
        "SELECT id, name FROM products WHERE id = ANY($1::int[])",
        [productIds],
      );
      for (const r of rows) {
        if (!String(r.name).startsWith(E2E_PREFIX)) {
          throw new Error(`refusing cleanup of non-E2E product ${r.id}`);
        }
      }
      await client.query("DELETE FROM products WHERE id = ANY($1::int[])", [productIds]);
    }
    if (customerIds.length) {
      const { rows } = await client.query(
        "SELECT id, name FROM customers WHERE id = ANY($1::int[])",
        [customerIds],
      );
      for (const r of rows) {
        if (!String(r.name).startsWith(E2E_PREFIX)) {
          throw new Error(`refusing cleanup of non-E2E customer ${r.id}`);
        }
      }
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

  const { url: baseUrl } = resolveBusinessRefLocalUrl({ requireIsolated: true });
  const effectiveUrl = process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim() || baseUrl;
  assertLocalBizrefDatabaseUrl(baseUrl);
  assertLocalBizrefDatabaseUrl(effectiveUrl);
  const connectionString = connectionStringForLocalPool(effectiveUrl);

  const pool = new pg.Pool({ connectionString, max: 4 });
  let apiPid = null;
  const fixtures = { customers: [], products: [], sales: [] };

  try {
    const { rows: dbRow } = await pool.query(
      "SELECT current_database() AS db, inet_server_addr()::text AS addr",
    );
    log("db", dbRow[0]?.db);
    log("inet_server_addr", dbRow[0]?.addr ?? "");
    if (dbRow[0]?.db !== LOCAL_BIZREF_DB_NAME) {
      throw new Error("database identity mismatch");
    }

    const spawned = await spawnIsolatedVerifyApi(TEST_PORT);
    apiPid = spawned.pid;
    const apiBase = spawned.baseUrl;
    const health = (await fetchApiHealthz(apiBase)).body;
    log("api_database", health?.database ?? null);
    if (health?.database !== LOCAL_BIZREF_DB_NAME) throw new Error("API database mismatch");

    await ensureE2eOwnerOnPool(pool);
    const owner = await login(apiBase, OWNER_MOBILE, OWNER_PIN);
    if (owner.status !== 200 || !owner.cookie) throw new Error("owner login failed");

    const cust = await api(apiBase, "/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Idem Probe Cust"), mobile: e2eMobile("1") }),
    });
    if (cust.status !== 201 || !cust.body?.id) throw new Error(`customer create failed: ${cust.status}`);
    fixtures.customers.push(cust.body.id);

    const prod = await api(apiBase, "/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Idem Probe Ring"),
        category: "rings",
        weight: "10",
        purity: "22K",
        metal_type: "gold",
        origin_type: "bill_only",
        quantity: 1,
      }),
    });
    if (prod.status !== 201 || !prod.body?.id) throw new Error(`product create failed: ${prod.status}`);
    fixtures.products.push(prod.body.id);

    const concurrentKey = randomUUID();
    const body1 = salePayload(cust.body.id, prod.body.id, concurrentKey);
    const body2 = salePayload(cust.body.id, prod.body.id, concurrentKey);
    log("idempotency_key_request_1", body1.idempotencyKey);
    log("idempotency_key_request_2", body2.idempotencyKey);
    log("same_idempotency_key", body1.idempotencyKey === body2.idempotencyKey);

    const [r1, r2] = await Promise.all([
      api(apiBase, "/sales", owner.cookie, { method: "POST", body: JSON.stringify(body1) }),
      api(apiBase, "/sales", owner.cookie, { method: "POST", body: JSON.stringify(body2) }),
    ]);

    if (r1.body?.id) fixtures.sales.push(r1.body.id);
    if (r2.body?.id && r2.body.id !== r1.body?.id) fixtures.sales.push(r2.body.id);

    log("response_1_status", r1.status);
    log("response_2_status", r2.status);
    log("response_1_id", r1.body?.id ?? null);
    log("response_2_id", r2.body?.id ?? null);
    log("response_1_error", r1.body?.error ?? null);
    log("response_2_error", r2.body?.error ?? null);
    log("same_sale_id", r1.body?.id != null && r1.body?.id === r2.body?.id);

    const key = concurrentKey;
    const { rows: salesForKey } = await pool.query(
      "SELECT id, idempotency_key FROM sales WHERE idempotency_key = $1 ORDER BY id",
      [key],
    );
    log("db_rows_for_key_count", salesForKey.length);
    log("db_sale_ids_for_key", salesForKey.map((r) => r.id));

    const ok =
      (r1.status === 200 || r1.status === 201)
      && (r2.status === 200 || r2.status === 201)
      && r1.body?.id != null
      && r1.body?.id === r2.body?.id
      && salesForKey.length === 1;
    log("probe_result", ok ? "PASS" : "FAIL");
    process.exitCode = ok ? 0 : 1;
  } catch (err) {
    console.error("probe_error:", err?.message ?? err);
    process.exitCode = 1;
  } finally {
    try {
      await cleanup(pool, fixtures);
      console.log("cleanup: removed probe fixtures");
    } catch (err) {
      console.error("cleanup failed:", err?.message ?? err);
      process.exitCode = 1;
    }
    if (apiPid) stopIsolatedVerifyApi(apiPid);
    await pool.end().catch(() => undefined);
  }
}

main();
