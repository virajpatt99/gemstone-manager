import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

export const RUN_ID = Date.now();
export const E2E_PREFIX = `E2E-${RUN_ID}`;
export const BASE = "http://127.0.0.1:8080/api";
export const OWNER_MOBILE = "8306409871";
export const OWNER_PIN = "1234";

/** E2E writes (API and SQL) are only allowed against the isolated local verify database. */
const E2E_ALLOWED_DATABASE = "gemstone_bizref_verify";

let apiTargetCheck = null;
function assertApiTargetIsVerifyDb() {
  apiTargetCheck ??= (async () => {
    const res = await fetch(`${BASE}/healthz`).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    if (body?.database !== E2E_ALLOWED_DATABASE) {
      throw new Error(
        `ABORT: API at ${BASE} reports database=${body?.database ?? "unreachable"}; E2E requires ${E2E_ALLOWED_DATABASE}`,
      );
    }
  })();
  return apiTargetCheck;
}

export async function assertSqlTargetIsVerifyDb(client) {
  const { rows } = await client.query(
    "SELECT current_database() AS db, inet_server_addr()::text AS addr",
  );
  const db = rows[0]?.db;
  const addr = String(rows[0]?.addr ?? "");
  const local = addr === "" || /^(127\.0\.0\.1|::1)(\/\d+)?$/.test(addr);
  if (db !== E2E_ALLOWED_DATABASE || !local) {
    throw new Error(
      `ABORT: E2E SQL connection is ${db} @ ${addr || "socket"}; E2E requires ${E2E_ALLOWED_DATABASE} on localhost`,
    );
  }
}

let mobileSeq = 0;

export function e2eName(label) {
  return `${E2E_PREFIX} ${label}`;
}

/** Unique 10-digit mobile; prefixDigit should be 6–9 for test ranges. */
export function e2eMobile(prefixDigit = "9") {
  mobileSeq += 1;
  const tail = `${RUN_ID}${mobileSeq}`;
  return `${prefixDigit}${tail.slice(-9)}`.slice(0, 10);
}

export function e2eBarcode(suffix) {
  return `${E2E_PREFIX}-${suffix}`;
}

export function createTracker() {
  return {
    users: [],
    customers: [],
    products: [],
    sales: [],
    purchases: [],
    exchanges: [],
    materialLots: [],
  };
}

/** Create product master (qty 0) then add opening stock when quantity > 0. */
export async function createProductWithStock(cookie, body) {
  const desiredQty = Math.max(0, parseInt(String(body.quantity ?? 0), 10) || 0);
  const productBody = { ...body, quantity: 0 };
  const res = await api("/products", cookie, {
    method: "POST",
    body: JSON.stringify(productBody),
  });
  if (res.status !== 201 || desiredQty <= 0) return res;
  const osRes = await api("/opening-stock", cookie, {
    method: "POST",
    body: JSON.stringify({
      productId: res.body.id,
      quantity: desiredQty,
      reason: "E2E test opening stock",
    }),
  });
  if (osRes.status !== 201) {
    return { status: osRes.status, body: osRes.body, product: res.body, error: "opening_stock_failed" };
  }
  res.body.quantity = desiredQty;
  return res;
}

export async function addOpeningStock(cookie, productId, quantity, reason = "E2E opening stock") {
  return api("/opening-stock", cookie, {
    method: "POST",
    body: JSON.stringify({ productId, quantity, reason }),
  });
}

export function track(tracker, type, id) {
  if (id == null || !tracker[type]) return;
  tracker[type].push(id);
}

export function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      if (!line || line.trim().startsWith("#")) continue;
      const i = line.indexOf("=");
      if (i === -1) continue;
      const key = line.slice(0, i).trim();
      let val = line.slice(i + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

export async function withDbClient(fn) {
  loadEnv();
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL missing for DB helper");
  }
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 15000,
  });
  await client.connect();
  try {
    await assertSqlTargetIsVerifyDb(client);
    return await fn(client);
  } finally {
    await client.end();
  }
}

export async function login(mobile, pin) {
  await assertApiTargetIsVerifyDb();
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile, pin }),
  });
  const cookies = res.headers.getSetCookie?.() ?? [];
  const cookie = cookies.map((c) => c.split(";")[0]).join("; ");
  return { status: res.status, cookie, body: await res.json().catch(() => null) };
}

export async function loginOwner() {
  const session = await login(OWNER_MOBILE, OWNER_PIN);
  if (session.status !== 200 || !session.cookie) {
    throw new Error(`Owner login failed: ${session.status}`);
  }
  return session;
}

let idempotencySeq = 0;

export function e2eIdempotencyKey(label = "idem") {
  idempotencySeq += 1;
  return `${E2E_PREFIX}-${label}-${idempotencySeq}`;
}

export async function api(path, cookie, opts = {}) {
  await assertApiTargetIsVerifyDb();
  let bodyPayload = opts.body;
  if (path === "/sales" && opts.method === "POST" && typeof bodyPayload === "string") {
    const parsed = JSON.parse(bodyPayload);
    if (parsed.idempotencyKey === undefined) {
      parsed.idempotencyKey = e2eIdempotencyKey("sale");
      bodyPayload = JSON.stringify(parsed);
    }
  }

  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    body: bodyPayload,
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      ...(opts.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body, headers: res.headers };
}

/**
 * Delete ONLY tracked rows created during the current E2E run.
 * Uses SQL for entities without DELETE APIs (sales, purchases, customers).
 */
export async function cleanupTracked(tracker, ownerCookie) {
  const warnings = [];
  const hasSqlWork =
    tracker.sales.length > 0 ||
    tracker.purchases.length > 0 ||
    tracker.customers.length > 0 ||
    tracker.exchanges.length > 0;

  let client = null;
  if (hasSqlWork) {
    loadEnv();
    if (!process.env.DATABASE_URL) {
      warnings.push("DATABASE_URL missing; skipped SQL cleanup");
    } else {
      client = new Client({
        connectionString: process.env.DATABASE_URL,
        connectionTimeoutMillis: 15000,
      });
      await client.connect();
      try {
        await assertSqlTargetIsVerifyDb(client);
      } catch (err) {
        await client.end().catch(() => undefined);
        throw err;
      }
    }
  }

  try {
    for (const exchangeId of [...(tracker.exchanges ?? [])].reverse()) {
      if (!client) break;
      await client.query(
        "DELETE FROM stock_movements WHERE entity_type = 'exchange' AND entity_id = $1",
        [exchangeId],
      );
      await client.query(
        "DELETE FROM audit_logs WHERE entity = 'exchange' AND entity_id = $1",
        [exchangeId],
      );
      await client.query("DELETE FROM exchange_returned_items WHERE exchange_id = $1", [exchangeId]);
      await client.query("DELETE FROM exchange_replacement_items WHERE exchange_id = $1", [exchangeId]);
      await client.query("DELETE FROM historical_bills WHERE import_source = $1", [`exchange:${exchangeId}`]);
      await client.query("DELETE FROM exchanges WHERE id = $1", [exchangeId]);
    }

    for (const saleId of [...tracker.sales].reverse()) {
      if (!client) break;
      await client.query(
        "DELETE FROM stock_movements WHERE entity_type = 'sale' AND entity_id = $1",
        [saleId],
      );
      await client.query(
        "DELETE FROM audit_logs WHERE entity = 'sale' AND entity_id = $1",
        [saleId],
      );
      await client.query(
        "DELETE FROM exchange_returned_items WHERE exchange_id IN (SELECT id FROM exchanges WHERE original_sale_id = $1)",
        [saleId],
      );
      await client.query(
        "DELETE FROM exchange_replacement_items WHERE exchange_id IN (SELECT id FROM exchanges WHERE original_sale_id = $1)",
        [saleId],
      );
      await client.query(
        "DELETE FROM historical_bills WHERE import_source IN (SELECT 'exchange:' || id::text FROM exchanges WHERE original_sale_id = $1)",
        [saleId],
      );
      await client.query("DELETE FROM exchanges WHERE original_sale_id = $1", [saleId]);
      await client.query("DELETE FROM payments WHERE sale_id = $1", [saleId]);
      await client.query("DELETE FROM sale_items WHERE sale_id = $1", [saleId]);
      await client.query("DELETE FROM historical_bills WHERE import_source = $1", [`sale:${saleId}`]);
      await client.query("DELETE FROM sales WHERE id = $1", [saleId]);
    }

    for (const purchaseId of [...tracker.purchases].reverse()) {
      if (!client) break;
      await client.query(
        "DELETE FROM material_lot_movements WHERE entity_type = 'purchase' AND entity_id = $1",
        [purchaseId],
      );
      await client.query(
        "DELETE FROM stock_movements WHERE entity_type = 'purchase' AND entity_id = $1",
        [purchaseId],
      );
      await client.query(
        "DELETE FROM audit_logs WHERE entity = 'purchase' AND entity_id = $1",
        [purchaseId],
      );
      await client.query("DELETE FROM purchase_payments WHERE purchase_id = $1", [purchaseId]);
      await client.query(
        "DELETE FROM material_lot_movements WHERE material_lot_id IN (SELECT id FROM material_stock_lots WHERE purchase_id = $1)",
        [purchaseId],
      );
      await client.query(
        "DELETE FROM material_lot_movements WHERE entity_type = 'material_refinement' AND entity_id IN (SELECT id FROM material_refinements WHERE purchase_id = $1)",
        [purchaseId],
      );
      await client.query(
        "DELETE FROM audit_logs WHERE entity = 'material_refinement' AND entity_id IN (SELECT id FROM material_refinements WHERE purchase_id = $1)",
        [purchaseId],
      );
      await client.query(
        "DELETE FROM material_refinements WHERE purchase_id = $1",
        [purchaseId],
      );
      await client.query(
        "DELETE FROM material_adjustments WHERE material_lot_id IN (SELECT id FROM material_stock_lots WHERE purchase_id = $1)",
        [purchaseId],
      );
      await client.query(
        "DELETE FROM material_opening_records WHERE material_lot_id IN (SELECT id FROM material_stock_lots WHERE purchase_id = $1)",
        [purchaseId],
      );
      await client.query("DELETE FROM material_stock_lots WHERE purchase_id = $1", [purchaseId]);
      await client.query("DELETE FROM purchase_items WHERE purchase_id = $1", [purchaseId]);
      await client.query("DELETE FROM purchases WHERE id = $1", [purchaseId]);
    }

    for (const lotId of [...(tracker.materialLots ?? [])].reverse()) {
      if (!client) break;
      await client.query("DELETE FROM material_lot_movements WHERE material_lot_id = $1", [lotId]);
      await client.query("DELETE FROM material_adjustments WHERE material_lot_id = $1", [lotId]);
      await client.query("DELETE FROM material_opening_records WHERE material_lot_id = $1", [lotId]);
      await client.query(
        "DELETE FROM audit_logs WHERE entity = 'material_lot' AND entity_id = $1",
        [lotId],
      );
      await client.query("DELETE FROM material_stock_lots WHERE id = $1", [lotId]);
    }

    for (const productId of [...tracker.products].reverse()) {
      if (client) {
        await client.query("DELETE FROM stock_adjustments WHERE product_id = $1", [productId]);
        await client.query("DELETE FROM opening_stock_records WHERE product_id = $1", [productId]);
        await client.query("DELETE FROM stock_movements WHERE product_id = $1", [productId]);
        await client.query(
          "DELETE FROM material_lot_movements WHERE entity_type = 'material_finished_product' AND entity_id = $1",
          [productId],
        );
        await client.query(
          "DELETE FROM audit_logs WHERE entity = 'product' AND entity_id = $1",
          [productId],
        );
      }
      const res = await api(`/products/${productId}`, ownerCookie, { method: "DELETE" });
      if (res.status !== 200) {
        warnings.push(`product ${productId} delete HTTP ${res.status}`);
      }
    }
    tracker.products.length = 0;

    for (const userId of [...tracker.users].reverse()) {
      if (userId === 1) continue;
      const res = await api(`/users/${userId}`, ownerCookie, { method: "DELETE" });
      if (res.status !== 200) {
        warnings.push(`user ${userId} delete HTTP ${res.status}`);
      }
    }

    for (const customerId of [...tracker.customers].reverse()) {
      if (!client) break;
      await client.query("DELETE FROM customers WHERE id = $1", [customerId]);
    }
  } finally {
    if (client) await client.end();
  }

  if (warnings.length > 0) {
    console.error("E2E_CLEANUP_WARNINGS:", warnings.join("; "));
  }

  return warnings;
}

export function makeExpect(checks) {
  return (name, ok, detail = "") => {
    checks.push({ name, ok, detail });
    console.log(name + ":", ok ? "PASS" : "FAIL", detail);
  };
}
