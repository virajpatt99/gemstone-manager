/**
 * READ-ONLY extended test/dev data audit — no DELETE/UPDATE/TRUNCATE.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const outPath = path.join(root, "scripts", "output", "test-data-cleanup-dry-run.json");

const OWNER_MOBILE = "8306409871";
const PROTECTED = { userId: 1, customerId: 1, productId: 1, saleId: 1 };
/** Explicit preserve — not test data by ID alone (operator instruction). */
const PRESERVE_PRODUCT_IDS = [1585, 1586, 1587, 1588, 1589, 1590, 1591, 1592, 1593, 1594];

const STRICT_PREFIX = /^(TEST|E2E-|test_|e2e-)/i;
const E2E_NOTE = /\bE2E\b/i;
const VERIFY_DOC = /verify-doc/i;

function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      if (!line || line.trim().startsWith("#")) continue;
      const i = line.indexOf("=");
      if (i === -1) continue;
      const key = line.slice(0, i).trim();
      if (process.env[key]) continue;
      let val = line.slice(i + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

function strictMarker(value) {
  return typeof value === "string" && STRICT_PREFIX.test(value.trim());
}

function e2eContextMarker(value) {
  return typeof value === "string" && (E2E_NOTE.test(value) || VERIFY_DOC.test(value));
}

function pushConfirmed(bucket, entry) {
  bucket.push(entry);
}

function pushUncertain(bucket, entry) {
  bucket.push(entry);
}

function pushPreserve(bucket, entry) {
  bucket.push(entry);
}

async function tableExists(client, table) {
  const { rows } = await client.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1`,
    [table],
  );
  return rows.length > 0;
}

async function columnExists(client, table, column) {
  const { rows } = await client.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
    [table, column],
  );
  return rows.length > 0;
}

async function scanTextMarkerRows(client, table, { idCols = ["id"], textCols, extraCols = [], limit = 5000 }) {
  if (!(await tableExists(client, table))) return [];
  const selectCols = [...new Set([...idCols, ...extraCols, ...textCols])].filter(Boolean);
  for (const col of selectCols) {
    if (!(await columnExists(client, table, col))) return [];
  }
  const { rows } = await client.query(
    `SELECT ${selectCols.join(", ")} FROM ${table} ORDER BY id LIMIT ${limit}`,
  );
  const hits = [];
  for (const row of rows) {
    const matched = textCols.filter(
      (c) => strictMarker(String(row[c] ?? "")) || e2eContextMarker(String(row[c] ?? "")),
    );
    if (matched.length) {
      hits.push({ row, matchedCols: matched });
    }
  }
  return hits;
}

async function countAll(client, table) {
  if (!(await tableExists(client, table))) return null;
  const { rows } = await client.query(`SELECT COUNT(*)::int AS c FROM ${table}`);
  return rows[0].c;
}

async function depsForProducts(client, productIds) {
  if (!productIds.length) return {};
  const checks = [
    ["sale_items", `SELECT COUNT(*)::int AS n FROM sale_items WHERE product_id = ANY($1::int[])`],
    ["purchase_items", `SELECT COUNT(*)::int AS n FROM purchase_items WHERE product_id = ANY($1::int[])`],
    ["exchange_returned_items", `SELECT COUNT(*)::int AS n FROM exchange_returned_items WHERE product_id = ANY($1::int[])`],
    ["exchange_replacement_items", `SELECT COUNT(*)::int AS n FROM exchange_replacement_items WHERE product_id = ANY($1::int[])`],
    ["stock_movements", `SELECT COUNT(*)::int AS n FROM stock_movements WHERE product_id = ANY($1::int[])`],
    ["opening_stock_records", `SELECT COUNT(*)::int AS n FROM opening_stock_records WHERE product_id = ANY($1::int[])`],
    ["stock_adjustments", `SELECT COUNT(*)::int AS n FROM stock_adjustments WHERE product_id = ANY($1::int[])`],
    ["product_images", `SELECT COUNT(*)::int AS n FROM product_images WHERE product_id = ANY($1::int[])`],
    [
      "material_refinements",
      `SELECT COUNT(*)::int AS n FROM material_refinements WHERE resulting_product_id = ANY($1::int[])`,
    ],
  ];
  const out = {};
  for (const [table, sql] of checks) {
    if (!(await tableExists(client, table))) continue;
    const needsProductId = /product_id|resulting_product_id/.test(sql);
    if (needsProductId && !(await columnExists(client, table, needsProductId && sql.includes("resulting_product_id") ? "resulting_product_id" : "product_id"))) {
      continue;
    }
    const { rows } = await client.query(sql, [productIds]);
    out[table] = rows[0].n;
  }
  return out;
}

async function perProductDeps(client, productId) {
  const map = {};
  const queries = [
    ["sale_items", `SELECT COUNT(*)::int AS n FROM sale_items WHERE product_id = $1`],
    ["stock_movements", `SELECT COUNT(*)::int AS n FROM stock_movements WHERE product_id = $1`],
    ["opening_stock_records", `SELECT COUNT(*)::int AS n FROM opening_stock_records WHERE product_id = $1`],
    ["product_images", `SELECT COUNT(*)::int AS n FROM product_images WHERE product_id = $1`],
  ];
  for (const [t, sql] of queries) {
    if (!(await tableExists(client, t))) continue;
    const { rows } = await client.query(sql, [productId]);
    map[t] = rows[0].n;
  }
  return map;
}

function assertReadOnlyShopAuditTarget(connectionString) {
  const u = new URL(connectionString.replace(/^postgres:/, "postgresql:"));
  const host = u.hostname.toLowerCase();
  const database = u.pathname.replace(/^\//, "") || "postgres";
  if (["127.0.0.1", "localhost", "::1"].includes(host)) {
    throw new Error(
      `ABORT: Refusing local database audit (${database} @ ${host}). Use Supabase shop DATABASE_URL.`,
    );
  }
  if (database === "gemstone_bizref_verify") {
    throw new Error("ABORT: Refusing gemstone_bizref_verify. Use production/staging Supabase DATABASE_URL.");
  }
  const looksShopRemote =
    /supabase|pooler\.supabase|aws-[0-9]+-/.test(connectionString) ||
    /^postgres\.[a-z0-9]+:/.test(connectionString.replace(/^postgresql:/, "postgres:"));
  if (!looksShopRemote) {
    throw new Error("ABORT: DATABASE_URL does not match expected Supabase/remote shop shape.");
  }
  console.log(`audit_target: read-only SELECT on host=${host} database=${database}`);
}

async function main() {
  loadEnv();
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL not set — dry-run skipped.");
    process.exit(2);
  }
  assertReadOnlyShopAuditTarget(process.env.DATABASE_URL);
  const require = createRequire(path.join(root, "lib", "db", "package.json"));
  const { Client } = require("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  const confirmed = [];
  const uncertain = [];
  const preserve = [];

  const tableNames = [
    "users",
    "customers",
    "products",
    "product_images",
    "sales",
    "sale_items",
    "payments",
    "purchases",
    "purchase_items",
    "purchase_payments",
    "material_stock_lots",
    "material_lot_movements",
    "material_refinements",
    "material_opening_records",
    "material_adjustments",
    "stock_movements",
    "opening_stock_records",
    "stock_adjustments",
    "exchanges",
    "exchange_returned_items",
    "exchange_replacement_items",
    "historical_bills",
    "purchase_bills",
    "staff_documents",
    "attendance",
    "audit_logs",
    "session",
  ];

  const rowCounts = {};
  for (const t of tableNames) {
    rowCounts[t] = await countAll(client, t);
  }

  // —— Products ——
  const products = (await client.query(
    `SELECT id, name, barcode, quantity, status, created_at FROM products ORDER BY id`,
  )).rows;

  for (const p of products) {
    if (PRESERVE_PRODUCT_IDS.includes(p.id)) {
      const deps = await perProductDeps(client, p.id);
      pushPreserve(preserve, {
        table: "products",
        id: p.id,
        reason: "Operator-mandated preserve (IDs 1585–1594); not test by ID alone",
        name: p.name,
        barcode: p.barcode,
        dependencyCounts: deps,
      });
      pushUncertain(uncertain, {
        table: "products",
        id: p.id,
        reason:
          "Only inventory in DB besides demo id=1; no TEST/E2E marker — treat as genuine until shop confirms; do not delete by ID",
        name: p.name,
        barcode: p.barcode,
        quantity: p.quantity,
        status: p.status,
        created_at: p.created_at,
        dependencyCounts: deps,
      });
      continue;
    }
    if (p.id === PROTECTED.productId) {
      pushPreserve(preserve, { table: "products", id: p.id, reason: "Protected demo product id=1" });
      continue;
    }
    const nameHit = strictMarker(p.name);
    const barcodeHit = strictMarker(p.barcode ?? "");
    if (nameHit || barcodeHit) {
      const deps = await perProductDeps(client, p.id);
      pushConfirmed(confirmed, {
        table: "products",
        id: p.id,
        evidence: nameHit ? "strict TEST/E2E- name prefix" : "strict TEST/E2E- barcode prefix",
        name: p.name,
        barcode: p.barcode,
        dependencyCounts: deps,
      });
    }
  }

  // —— Customers ——
  if (await tableExists(client, "customers")) {
    const customers = (await client.query(
      `SELECT id, name, mobile, city, user_id, notes FROM customers ORDER BY id`,
    )).rows;
    for (const c of customers) {
      if (c.id === PROTECTED.customerId) {
        pushPreserve(preserve, { table: "customers", id: c.id, reason: "Protected demo customer id=1" });
        continue;
      }
      if (c.mobile === OWNER_MOBILE) {
        pushPreserve(preserve, { table: "customers", id: c.id, reason: "Owner-linked mobile pattern" });
        continue;
      }
      if (strictMarker(c.name)) {
        pushConfirmed(confirmed, {
          table: "customers",
          id: c.id,
          evidence: "strict TEST/E2E- name prefix",
          name: c.name,
          mobile: c.mobile,
        });
      } else if (c.city === "E2E" || e2eContextMarker(c.notes ?? "")) {
        pushUncertain(uncertain, {
          table: "customers",
          id: c.id,
          reason: "E2E city/notes hint — verify manually before delete",
          name: c.name,
          mobile: c.mobile,
        });
      }
    }
  }

  // —— Users ——
  if (await tableExists(client, "users")) {
    const users = (await client.query(
      `SELECT id, name, mobile, role, status, avatar_url FROM users ORDER BY id`,
    )).rows;
    for (const u of users) {
      if (u.id === PROTECTED.userId || u.mobile === OWNER_MOBILE || u.role === "owner") {
        pushPreserve(preserve, {
          table: "users",
          id: u.id,
          reason: "Owner / operational account — never auto-delete",
          role: u.role,
        });
        continue;
      }
      if (strictMarker(u.name)) {
        pushConfirmed(confirmed, {
          table: "users",
          id: u.id,
          evidence: "strict TEST/E2E- name prefix",
          name: u.name,
          mobile: u.mobile,
          role: u.role,
          hasAvatar: Boolean(u.avatar_url),
        });
      } else if (/^(9999|8888|7777|7666|7555|7544|7533|7522|7511)/.test(String(u.mobile ?? ""))) {
        pushUncertain(uncertain, {
          table: "users",
          id: u.id,
          reason: "Test-style mobile prefix only — insufficient alone (see cleanup-test-data.mjs)",
          name: u.name,
          mobile: u.mobile,
        });
      }
    }
  }

  // —— Sales & items ——
  if (await tableExists(client, "sales")) {
    const sales = (await client.query(
      `SELECT id, customer_id, notes, void_reason, status, created_at FROM sales ORDER BY id`,
    )).rows;
    for (const s of sales) {
      if (s.id === PROTECTED.saleId) {
        pushPreserve(preserve, { table: "sales", id: s.id, reason: "Protected sale id=1" });
        continue;
      }
      const notesHit = strictMarker(s.notes ?? "") || e2eContextMarker(s.notes ?? "");
      const voidHit = e2eContextMarker(s.void_reason ?? "");
      if (strictMarker(s.notes ?? "") || (notesHit && voidHit)) {
        pushConfirmed(confirmed, {
          table: "sales",
          id: s.id,
          evidence: strictMarker(s.notes ?? "")
            ? "strict TEST/E2E- sale notes"
            : "E2E markers in notes and void_reason",
          customer_id: s.customer_id,
          status: s.status,
        });
      } else if (notesHit || voidHit) {
        pushUncertain(uncertain, {
          table: "sales",
          id: s.id,
          reason: "Partial E2E text in notes/void — verify customer linkage",
          customer_id: s.customer_id,
        });
      }
    }
  }

  if (await tableExists(client, "sale_items")) {
    const confirmedProductIds = new Set(confirmed.filter((c) => c.table === "products").map((c) => c.id));
    const confirmedSaleIds = new Set(confirmed.filter((c) => c.table === "sales").map((c) => c.id));
    const { rows } = await client.query(`SELECT id, sale_id, product_id FROM sale_items ORDER BY id`);
    for (const si of rows) {
      if (confirmedSaleIds.has(si.sale_id) || confirmedProductIds.has(si.product_id)) {
        pushConfirmed(confirmed, {
          table: "sale_items",
          id: si.id,
          evidence: "linked to confirmed test sale or product",
          sale_id: si.sale_id,
          product_id: si.product_id,
        });
      }
    }
  }

  // —— Payments ——
  if (await tableExists(client, "payments")) {
    const confirmedSaleIds = confirmed.filter((c) => c.table === "sales").map((c) => c.id);
    if (confirmedSaleIds.length) {
      const { rows } = await client.query(
        `SELECT id, sale_id, amount FROM payments WHERE sale_id = ANY($1::int[])`,
        [confirmedSaleIds],
      );
      for (const p of rows) {
        pushConfirmed(confirmed, {
          table: "payments",
          id: p.id,
          evidence: "payment on confirmed test sale",
          sale_id: p.sale_id,
        });
      }
    }
  }

  // —— Purchases ——
  if (await tableExists(client, "purchases")) {
    const purchases = (await client.query(
      `SELECT id, bill_number, supplier_name, notes, document_url FROM purchases ORDER BY id`,
    )).rows;
    for (const p of purchases) {
      const fields = [p.bill_number, p.supplier_name, p.notes, p.document_url].filter(Boolean);
      const strict = fields.some((v) => strictMarker(String(v)));
      const verify = fields.some((v) => VERIFY_DOC.test(String(v)));
      if (strict || verify) {
        pushConfirmed(confirmed, {
          table: "purchases",
          id: p.id,
          evidence: strict ? "TEST/E2E- marker on purchase fields" : "verify-doc marker (cleanup-test-data)",
          bill_number: p.bill_number,
        });
      }
    }
  }

  if (await tableExists(client, "purchase_items")) {
    const confirmedPurchaseIds = new Set(confirmed.filter((c) => c.table === "purchases").map((c) => c.id));
    const confirmedProductIds = new Set(confirmed.filter((c) => c.table === "products").map((c) => c.id));
    const { rows } = await client.query(`SELECT id, purchase_id, product_id FROM purchase_items ORDER BY id`);
    for (const pi of rows) {
      if (confirmedPurchaseIds.has(pi.purchase_id) || (pi.product_id && confirmedProductIds.has(pi.product_id))) {
        pushConfirmed(confirmed, {
          table: "purchase_items",
          id: pi.id,
          evidence: "linked to confirmed test purchase or product",
          purchase_id: pi.purchase_id,
          product_id: pi.product_id,
        });
      }
    }
  }

  if (await tableExists(client, "purchase_payments")) {
    const confirmedPurchaseIds = confirmed.filter((c) => c.table === "purchases").map((c) => c.id);
    if (confirmedPurchaseIds.length) {
      const { rows } = await client.query(
        `SELECT id, purchase_id, amount FROM purchase_payments WHERE purchase_id = ANY($1::int[])`,
        [confirmedPurchaseIds],
      );
      for (const pp of rows) {
        pushConfirmed(confirmed, {
          table: "purchase_payments",
          id: pp.id,
          evidence: "payment on confirmed test purchase",
          purchase_id: pp.purchase_id,
        });
      }
    }
  }

  // —— Material ——
  if (await tableExists(client, "material_stock_lots")) {
    const lots = (await client.query(
      `SELECT id, material_name, notes, purchase_id FROM material_stock_lots ORDER BY id`,
    )).rows;
    for (const lot of lots) {
      if (strictMarker(lot.material_name) || strictMarker(lot.notes ?? "")) {
        pushConfirmed(confirmed, {
          table: "material_stock_lots",
          id: lot.id,
          evidence: "TEST/E2E- material name or notes",
          material_name: lot.material_name,
        });
      }
    }
  }

  if (await tableExists(client, "material_refinements")) {
    const refs = (await client.query(
      `SELECT id, refinement_number, notes, resulting_product_id FROM material_refinements ORDER BY id`,
    )).rows;
    for (const r of refs) {
      if (strictMarker(r.refinement_number ?? "") || strictMarker(r.notes ?? "")) {
        pushConfirmed(confirmed, {
          table: "material_refinements",
          id: r.id,
          evidence: "TEST/E2E- refinement fields",
          resulting_product_id: r.resulting_product_id,
        });
      }
    }
  }

  const confirmedLotIds = new Set(confirmed.filter((c) => c.table === "material_stock_lots").map((c) => c.id));
  if (await tableExists(client, "material_lot_movements")) {
    for (const { row, matchedCols } of await scanTextMarkerRows(client, "material_lot_movements", {
      textCols: ["reason", "reference", "movement_type"],
      extraCols: ["material_lot_id"],
    })) {
      if (confirmedLotIds.has(row.material_lot_id)) {
        pushConfirmed(confirmed, {
          table: "material_lot_movements",
          id: row.id,
          evidence: "linked to confirmed test material lot",
          material_lot_id: row.material_lot_id,
        });
      } else if (matchedCols.some((c) => strictMarker(String(row[c] ?? "")))) {
        pushConfirmed(confirmed, {
          table: "material_lot_movements",
          id: row.id,
          evidence: "strict TEST/E2E marker in movement fields",
          material_lot_id: row.material_lot_id,
        });
      }
    }
  }

  // —— Stock movements / opening / adjustments ——
  for (const [table, textCols, extraCols] of [
    ["stock_movements", ["reason", "reference", "movement_type"], ["product_id"]],
    ["opening_stock_records", ["reason", "reference"], ["product_id"]],
    ["stock_adjustments", ["reason", "reference"], ["product_id"]],
    ["material_opening_records", ["reason", "reference"], ["material_lot_id"]],
    ["material_adjustments", ["reason", "reference"], ["material_lot_id"]],
  ]) {
    for (const { row, matchedCols } of await scanTextMarkerRows(client, table, { textCols, extraCols })) {
      const strictHit = matchedCols.some((c) => strictMarker(String(row[c] ?? "")));
      if (!strictHit && !matchedCols.some((c) => e2eContextMarker(String(row[c] ?? "")))) continue;
      pushConfirmed(confirmed, {
        table,
        id: row.id,
        evidence: strictHit
          ? "strict TEST/E2E marker in reason/reference/type fields"
          : "E2E context in reason/reference fields",
        product_id: row.product_id ?? null,
        material_lot_id: row.material_lot_id ?? null,
      });
    }
  }

  // —— Exchanges ——
  const confirmedExchangeIds = new Set();
  if (await tableExists(client, "exchanges")) {
    const { rows } = await client.query(
      `SELECT id, exchange_number, notes, reason, status FROM exchanges ORDER BY id`,
    );
    for (const ex of rows) {
      const fields = [ex.exchange_number, ex.notes, ex.reason].filter(Boolean).map(String);
      const strict = fields.some((v) => strictMarker(v));
      const e2e = fields.some((v) => e2eContextMarker(v));
      if (strict || (strictMarker(ex.notes ?? "") && e2e)) {
        confirmedExchangeIds.add(ex.id);
        pushConfirmed(confirmed, {
          table: "exchanges",
          id: ex.id,
          evidence: strict ? "TEST/E2E exchange number or notes" : "E2E/TEST exchange notes",
        });
      } else if (e2e) {
        pushUncertain(uncertain, {
          table: "exchanges",
          id: ex.id,
          reason: "Partial E2E text on exchange — verify sale/customer linkage",
        });
      }
    }
  }

  for (const [table, fk] of [
    ["exchange_returned_items", "exchange_id"],
    ["exchange_replacement_items", "exchange_id"],
  ]) {
    if (!(await tableExists(client, table)) || !confirmedExchangeIds.size) continue;
    const { rows } = await client.query(
      `SELECT id, ${fk} AS parent_id, product_id FROM ${table} WHERE ${fk} = ANY($1::int[])`,
      [[...confirmedExchangeIds]],
    );
    for (const row of rows) {
      pushConfirmed(confirmed, {
        table,
        id: row.id,
        evidence: "linked to confirmed test exchange",
        exchange_id: row.parent_id,
        product_id: row.product_id,
      });
    }
  }

  // —— Staff / profile assets ——
  if (await tableExists(client, "staff_documents")) {
    const { rows } = await client.query(
      `SELECT id, user_id, doc_type, doc_name, storage_path FROM staff_documents ORDER BY id`,
    );
    for (const d of rows) {
      const fields = [d.storage_path, d.doc_name, d.doc_type].filter(Boolean).map(String);
      if (fields.some((v) => strictMarker(v) || VERIFY_DOC.test(v))) {
        pushConfirmed(confirmed, {
          table: "staff_documents",
          id: d.id,
          evidence: "TEST/verify-doc marker on staff document",
          user_id: d.user_id,
        });
      }
    }
  }

  if (await tableExists(client, "attendance")) {
    const { rows } = await client.query(`SELECT id, user_id, worker_name, date FROM attendance ORDER BY id`);
    for (const a of rows) {
      if (strictMarker(a.worker_name)) {
        pushConfirmed(confirmed, {
          table: "attendance",
          id: a.id,
          evidence: "TEST/E2E worker_name on attendance row",
          user_id: a.user_id,
        });
      }
    }
  }

  if (await tableExists(client, "users")) {
    const { rows } = await client.query(
      `SELECT id, avatar_url FROM users WHERE avatar_url IS NOT NULL AND avatar_url <> ''`,
    );
    for (const u of rows) {
      if (VERIFY_DOC.test(u.avatar_url) || strictMarker(u.avatar_url)) {
        pushUncertain(uncertain, {
          table: "users",
          id: u.id,
          reason: "verify-doc or TEST path in avatar_url — confirm before delete",
          avatar_url: u.avatar_url,
        });
      }
    }
  }

  // —— Historical / purchase bills ——
  if (await tableExists(client, "historical_bills")) {
    const { rows } = await client.query(
      `SELECT id, customer_name, import_source FROM historical_bills ORDER BY id`,
    );
    for (const b of rows) {
      if (strictMarker(b.customer_name ?? "")) {
        pushConfirmed(confirmed, {
          table: "historical_bills",
          id: b.id,
          evidence: "TEST/E2E- customer_name on historical bill",
          import_source: b.import_source,
        });
      } else if (typeof b.import_source === "string" && /^sale:\d+$/.test(b.import_source)) {
        pushUncertain(uncertain, {
          table: "historical_bills",
          id: b.id,
          reason: "import_source sale:* without TEST name — verify against sale record",
          import_source: b.import_source,
        });
      }
    }
  }

  // —— Audit log sample (E2E actions) ——
  if (await tableExists(client, "audit_logs")) {
    const entityCol = (await columnExists(client, "audit_logs", "entity_type")) ? "entity_type" : "entity";
    const { rows } = await client.query(
      `SELECT id, action, ${entityCol} AS entity_kind, entity_id FROM audit_logs
       WHERE action ILIKE '%E2E%' OR action ILIKE '%TEST%' ORDER BY id DESC LIMIT 100`,
    );
    for (const a of rows) {
      pushUncertain(uncertain, {
        table: "audit_logs",
        id: a.id,
        reason: "Audit action text mentions TEST/E2E — log row only; does not imply entity delete",
        action: a.action,
        entity: a.entity_kind,
        entity_id: a.entity_id,
      });
    }
  }

  const confirmedProductIds = [...new Set(confirmed.filter((c) => c.table === "products").map((c) => c.id))];
  const aggregateProductDeps = await depsForProducts(client, confirmedProductIds);
  const preserveProductDeps = await depsForProducts(client, PRESERVE_PRODUCT_IDS);

  const salesByCustomer = {};
  if (await tableExists(client, "sales")) {
    const { rows } = await client.query(
      `SELECT customer_id, COUNT(*)::int AS n FROM sales GROUP BY customer_id`,
    );
    for (const r of rows) salesByCustomer[r.customer_id] = r.n;
  }

  const classifiedKeys = new Set(
    [...confirmed, ...uncertain, ...preserve].map((r) => `${r.table}:${r.id}`),
  );

  const operationalNoTestMarker = [];
  async function snapshotRows(table, sql, mapRow) {
    if (!(await tableExists(client, table))) return;
    const { rows } = await client.query(sql);
    for (const row of rows) {
      if (classifiedKeys.has(`${table}:${row.id}`)) continue;
      operationalNoTestMarker.push(mapRow(row));
    }
  }

  await snapshotRows(
    "sales",
    `SELECT id, customer_id, status, notes, created_at FROM sales ORDER BY id`,
    (r) => ({
      table: "sales",
      id: r.id,
      recommendation: "Keep until verified — no TEST/E2E marker",
      customer_id: r.customer_id,
      status: r.status,
      notes: r.notes,
    }),
  );
  await snapshotRows(
    "sale_items",
    `SELECT id, sale_id, product_id FROM sale_items ORDER BY id`,
    (r) => ({
      table: "sale_items",
      id: r.id,
      recommendation: "Keep — linked sale/product not confirmed test",
      sale_id: r.sale_id,
      product_id: r.product_id,
    }),
  );
  await snapshotRows(
    "payments",
    `SELECT id, sale_id, amount FROM payments ORDER BY id`,
    (r) => ({
      table: "payments",
      id: r.id,
      recommendation: "Keep — payment on non-test sale",
      sale_id: r.sale_id,
      amount: r.amount,
    }),
  );
  await snapshotRows(
    "purchases",
    `SELECT id, bill_number, supplier_name, notes FROM purchases ORDER BY id`,
    (r) => ({
      table: "purchases",
      id: r.id,
      recommendation: "Keep until verified — no TEST/E2E/verify-doc marker",
      bill_number: r.bill_number,
      supplier_name: r.supplier_name,
    }),
  );
  await snapshotRows(
    "purchase_items",
    `SELECT id, purchase_id, product_id, intake_type FROM purchase_items ORDER BY id`,
    (r) => ({
      table: "purchase_items",
      id: r.id,
      recommendation: "Keep — linked purchase not confirmed test",
      purchase_id: r.purchase_id,
      product_id: r.product_id,
      intake_type: r.intake_type,
    }),
  );
  await snapshotRows(
    "customers",
    `SELECT id, name, mobile, city FROM customers ORDER BY id`,
    (r) => ({
      table: "customers",
      id: r.id,
      recommendation: r.id === PROTECTED.customerId ? "Protected demo customer" : "Keep — no TEST marker",
      name: r.name,
      mobile: r.mobile,
    }),
  );
  await snapshotRows(
    "users",
    `SELECT id, name, mobile, role FROM users ORDER BY id`,
    (r) => ({
      table: "users",
      id: r.id,
      recommendation:
        r.id === PROTECTED.userId || r.role === "owner"
          ? "Owner — never delete"
          : "Keep — no TEST marker; verify role before import cleanup",
      name: r.name,
      mobile: r.mobile,
      role: r.role,
    }),
  );
  await snapshotRows(
    "material_stock_lots",
    `SELECT id, material_name, notes FROM material_stock_lots ORDER BY id`,
    (r) => ({
      table: "material_stock_lots",
      id: r.id,
      recommendation: "Keep until verified — no TEST marker",
      material_name: r.material_name,
    }),
  );
  await snapshotRows(
    "attendance",
    `SELECT id, user_id, worker_name, date FROM attendance ORDER BY id`,
    (r) => ({
      table: "attendance",
      id: r.id,
      recommendation: "Keep — no TEST worker_name marker",
      user_id: r.user_id,
      worker_name: r.worker_name,
    }),
  );

  const summary = {
    confirmedTestRecords: confirmed.length,
    uncertainRecords: uncertain.length,
    preserveRecords: preserve.length,
    productsTotal: products.length,
    genuinePresumed: products.length - confirmedProductIds.length - preserve.filter((p) => p.table === "products").length,
  };

  const report = {
    generatedAt: new Date().toISOString(),
    readOnly: true,
    methodology: {
      confirmed: "Strict TEST/E2E-/test_/e2e- prefix on names/barcodes/notes OR verify-doc OR linkage to confirmed parent",
      uncertain: "Partial hints (E2E city, test mobile, import_source, audit log text) — manual review required",
      preserve: "Protected ids (owner/demo), owner mobile, operator-mandated product ids 1585–1594",
      excluded: "ID magnitude, dates, quantities alone are NOT evidence",
    },
    rowCounts,
    totals: summary,
    confirmedTestCandidates: confirmed,
    uncertainCandidates: uncertain,
    preserveMandatory: preserve,
    dependencyTotalsForConfirmedProducts: aggregateProductDeps,
    dependencyTotalsForPreserveProducts1585to1594: preserveProductDeps,
    customerSaleCounts: salesByCustomer,
    operationalRecordsNoTestMarker: operationalNoTestMarker,
    legacyApprovedIdRangesNotEvidence: {
      note: "scripts/cleanup-test-data.mjs APPROVED ranges (ids 2–46 etc.) are historical audit lists — never delete without per-row TEST markers",
      productIds: "2–42",
      userIds: "2–46",
      customerIds: "2–15",
    },
    proposedDeletionOrderConfirmedOnly: confirmed.length
      ? [
          "1. pg_dump full backup + export inventory Excel reports",
          "2. Human approve confirmedTestCandidates list (IDs + evidence)",
          "3. Delete dependents: payments → sale_items → sales (test only)",
          "4. purchase_items → purchase_payments → purchases; material lot movements → lots",
          "5. stock_movements, opening_stock_records, stock_adjustments for test products",
          "6. product_images → products; exchange items → exchanges",
          "7. customers/users only if confirmed isolated test accounts (never id=1 / owner mobile)",
          "8. Re-run reconciliation + dry-run audit",
        ]
      : ["No confirmed test records — no deletion recommended"],
    backupPlan:
      "pg_dump -Fc before any future delete; retain scripts/reports/6B-3-testing-inventory-cleanup-plan.json for legacy E2E product ID lists",
    references: [
      "scripts/cleanup-test-data.mjs (legacy APPROVED id ranges 2–46)",
      "scripts/execute-testing-product-cleanup-6b3.mjs (193 E2E product plan)",
      "scripts/e2e-helpers.mjs (E2E-${RUN_ID} disposable prefix)",
    ],
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
  await client.end();
  console.log(JSON.stringify({ outPath, totals: summary, rowCounts }, null, 2));
}

main().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
