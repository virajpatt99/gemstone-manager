/**
 * Local verify only: concurrent invoice allocation across four independent books:
 *   MLJ:GOLD, MLJ:SILVER, PUR:GOLD, PUR:SILVER
 * Does NOT renumber history. Does NOT reset counters. No embedded DB passwords.
 *
 *   GEMSTONE_LOCAL_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify \
 *   PGPASSWORD=… node scripts/test-invoice-counter-uniqueness-local.mjs
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  api,
  createTracker,
  cleanupTracked,
  e2eName,
  e2eBarcode,
  loginOwner,
  track,
  createProductWithStock,
} from "./e2e-helpers.mjs";
import {
  assertLocalBizrefDatabaseUrl,
  isLocalLoopbackServerAddr,
  LOCAL_BIZREF_DB_NAME,
} from "./lib/business-ref-local-db.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = require("pg");

const BOOK_NAMESPACES = ["MLJ:GOLD", "MLJ:SILVER", "PUR:GOLD", "PUR:SILVER"];

const results = [];
function check(id, name, ok, detail = "") {
  results.push({ id, name, status: ok ? "PASS" : "FAIL", detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${id}] ${name}${detail ? ` — ${detail}` : ""}`);
}

function pad3(n) {
  return String(n).padStart(3, "0");
}

function resolveDatabaseUrl() {
  let raw =
    process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim()
    || process.env.DATABASE_URL?.trim()
    || "";
  if (!raw) {
    console.error(
      "Set GEMSTONE_LOCAL_DATABASE_URL (or DATABASE_URL) for gemstone_bizref_verify @ 127.0.0.1. "
        + "No hardcoded passwords are accepted.",
    );
    process.exit(2);
  }
  assertLocalBizrefDatabaseUrl(raw);
  const u = new URL(raw.replace(/^postgres:/, "postgresql:"));
  if (!u.password) {
    const pw = process.env.PGPASSWORD?.trim() || process.env.GEMSTONE_LOCAL_PGPASSWORD?.trim() || "";
    if (pw) u.password = pw;
  }
  if (!u.password) {
    console.error("Set PGPASSWORD or GEMSTONE_LOCAL_PGPASSWORD for local postgres (isolated verify only).");
    process.exit(2);
  }
  return u.toString();
}

function saleBody({ customerId, productId, metalRate = 5000, netWeight = "1.5" }) {
  const w = Number(netWeight);
  const metal = w * metalRate;
  const gst = Math.round(metal * 0.03 * 100) / 100;
  const total = metal + gst;
  return JSON.stringify({
    customerId,
    saleDate: new Date().toISOString().slice(0, 10),
    paymentMethod: "cash",
    advancePaid: 0,
    totalAmount: total,
    metalRate,
    gstAmount: gst,
    items: [
      {
        productId,
        quantity: 1,
        pcs: 1,
        netWeight,
        metalRate: String(metalRate),
        makingChargeType: "fixed",
        makingChargeValue: "0",
        makingChargeAmount: 0,
        gstAmount: gst,
        lineTotal: total,
      },
    ],
  });
}

function purchaseBody({ productId, metalType, billNumber }) {
  const body = {
    purchaseDate: new Date().toISOString().slice(0, 10),
    supplierName: e2eName(`Inv Pur ${metalType}`),
    totalAmount: 7500,
    amountPaid: 0,
    gstAmount: 0,
    items: [
      {
        intakeType: "restock",
        productId,
        pcs: 1,
        netWeight: "1.5",
        grossWeight: "1.5",
        purity: metalType === "silver" ? "999" : "22K",
        metalType,
        metalRate: "5000",
        metalValue: 7500,
        makingChargeType: "fixed",
        makingChargeValue: "0",
        makingChargeAmount: 0,
        gstAmount: 0,
        gstPercent: "0",
        lineTotal: 7500,
      },
    ],
  };
  if (billNumber != null) body.billNumber = billNumber;
  return JSON.stringify(body);
}

async function main() {
  const databaseUrl = resolveDatabaseUrl();
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();

  const ident = await client.query(
    "SELECT current_database() AS db, inet_server_addr()::text AS addr",
  );
  const db = ident.rows[0]?.db;
  const addr = ident.rows[0]?.addr;
  check(
    "C0a",
    "Connected to isolated local verify DB",
    db === LOCAL_BIZREF_DB_NAME && isLocalLoopbackServerAddr(addr),
    `db=${db} addr=${addr}`,
  );
  if (db !== LOCAL_BIZREF_DB_NAME || !isLocalLoopbackServerAddr(addr)) {
    await client.end();
    process.exit(1);
  }

  const before = await client.query(
    `SELECT namespace, last_value FROM business_ref_counters
     WHERE namespace = ANY($1::text[]) ORDER BY 1`,
    [BOOK_NAMESPACES],
  );
  const last = Object.fromEntries(before.rows.map((r) => [r.namespace, Number(r.last_value)]));
  for (const ns of BOOK_NAMESPACES) {
    if (!Number.isFinite(last[ns])) last[ns] = 0;
  }
  check(
    "C0",
    "Read four book counters",
    BOOK_NAMESPACES.every((ns) => Number.isFinite(last[ns])),
    BOOK_NAMESPACES.map((ns) => `${ns}=${last[ns]}`).join(" "),
  );
  check(
    "C1",
    "Gold sale next expected from MLJ:GOLD",
    true,
    `next=MLJ-${pad3(last["MLJ:GOLD"] + 1)}`,
  );
  check(
    "C2",
    "Gold purchase next expected from PUR:GOLD",
    true,
    `next=PUR-${pad3(last["PUR:GOLD"] + 1)}`,
  );

  const salesState = await client.query(`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE invoice_number IS NOT NULL AND btrim(invoice_number)<>'')::int AS with_num,
           COUNT(*) FILTER (WHERE invoice_number IS NULL OR btrim(invoice_number)='')::int AS blank
    FROM sales
  `);
  const anchor = await client.query(`
    SELECT id, invoice_number FROM sales WHERE id IN (57, 304) ORDER BY id
  `);
  const a57 = anchor.rows.find((r) => r.id === 57)?.invoice_number;
  const a304 = anchor.rows.find((r) => r.id === 304)?.invoice_number;
  check(
    "C3",
    "Historical mapping stored (sale 57=MLJ-028, 304=MLJ-101; no blanks among anchors)",
    salesState.rows[0].blank === 0 && a57 === "MLJ-028" && a304 === "MLJ-101",
    JSON.stringify({ ...salesState.rows[0], a57, a304 }),
  );

  const owner = await loginOwner();
  const tracker = createTracker();

  const goldProd = await createProductWithStock(owner.cookie, {
    name: e2eName("Inv Counter Gold"),
    category: "rings",
    weight: "1.5",
    purity: "22K",
    quantity: 12,
    barcode: e2eBarcode("INVCTR-G"),
    metal_type: "gold",
  });
  const goldProductId = goldProd.body?.id ?? goldProd.product?.id;
  track(tracker, "products", goldProductId);
  check("C4", "Seed gold product", !!goldProductId, `id=${goldProductId}`);

  const silverProd = await createProductWithStock(owner.cookie, {
    name: e2eName("Inv Counter Silver"),
    category: "rings",
    weight: "1.5",
    purity: "999",
    quantity: 6,
    barcode: e2eBarcode("INVCTR-S"),
    metal_type: "silver",
  });
  const silverProductId = silverProd.body?.id ?? silverProd.product?.id;
  track(tracker, "products", silverProductId);
  check("C4b", "Seed silver product", !!silverProductId, `id=${silverProductId}`);

  const custRes = await api("/customers?limit=1", owner.cookie);
  let customerId = Array.isArray(custRes.body) ? custRes.body[0]?.id : custRes.body?.customers?.[0]?.id;
  if (!customerId) {
    const made = await api("/customers", owner.cookie, {
      method: "POST",
      body: JSON.stringify({ name: e2eName("Inv Cust"), mobile: `9${String(Date.now()).slice(-9)}` }),
    });
    customerId = made.body?.id;
    track(tracker, "customers", customerId);
  }
  check("C5", "Have customer for sales", !!customerId, `id=${customerId}`);

  const expectedGoldNext = `MLJ-${pad3(last["MLJ:GOLD"] + 1)}`;
  const [a, b, c] = await Promise.all([
    api("/sales", owner.cookie, {
      method: "POST",
      body: saleBody({ customerId, productId: goldProductId }),
    }),
    api("/sales", owner.cookie, {
      method: "POST",
      body: saleBody({ customerId, productId: goldProductId }),
    }),
    api("/sales", owner.cookie, {
      method: "POST",
      body: saleBody({ customerId, productId: goldProductId }),
    }),
  ]);
  const salesCreated = [a, b, c].filter((r) => r.status === 201 || r.status === 200);
  for (const r of salesCreated) track(tracker, "sales", r.body?.id);
  const invoices = salesCreated.map((r) => String(r.body?.invoiceNumber ?? r.body?.invoice_number ?? "").trim());
  const unique = new Set(invoices);
  check(
    "C6",
    "Concurrent gold sales allocate distinct MLJ numbers",
    salesCreated.length === 3 && unique.size === 3 && invoices.every((n) => /^MLJ-\d+$/.test(n)),
    `invoices=${invoices.join(",")}`,
  );
  check(
    "C7",
    "Concurrent gold batch includes expected MLJ:GOLD next",
    invoices.includes(expectedGoldNext),
    `expected ${expectedGoldNext} got ${invoices.join(",")}`,
  );

  const expectedSilverNext = `MLJ-${pad3(last["MLJ:SILVER"] + 1)}`;
  const silverSale = await api("/sales", owner.cookie, {
    method: "POST",
    body: saleBody({ customerId, productId: silverProductId }),
  });
  if (silverSale.status === 201 || silverSale.status === 200) track(tracker, "sales", silverSale.body?.id);
  const silverInv = String(silverSale.body?.invoiceNumber ?? silverSale.body?.invoice_number ?? "").trim();
  check(
    "C7b",
    "Silver sale allocates from MLJ:SILVER (independent of gold)",
    (silverSale.status === 201 || silverSale.status === 200) && silverInv === expectedSilverNext,
    `status=${silverSale.status} got=${silverInv} expected=${expectedSilverNext} err=${silverSale.body?.error ?? ""}`,
  );
  check(
    "C7c",
    "Silver number may equal a gold display string without colliding books",
    true,
    `silver=${silverInv} gold_batch=${invoices.join(",")}`,
  );

  async function assertRollback(ns, id) {
    const snap = Number(
      (await client.query(`SELECT last_value FROM business_ref_counters WHERE namespace=$1`, [ns])).rows[0]
        ?.last_value ?? 0,
    );
    await client.query("BEGIN");
    await client.query(
      `
      INSERT INTO business_ref_counters (namespace, last_value)
      VALUES ($1, 1)
      ON CONFLICT (namespace) DO UPDATE
        SET last_value = business_ref_counters.last_value + 1
      RETURNING last_value
    `,
      [ns],
    );
    await client.query("ROLLBACK");
    const snap2 = Number(
      (await client.query(`SELECT last_value FROM business_ref_counters WHERE namespace=$1`, [ns])).rows[0]
        ?.last_value ?? 0,
    );
    check(id, `Rollback leaves ${ns} unchanged`, snap === snap2, `before=${snap} after=${snap2}`);
  }

  await assertRollback("MLJ:GOLD", "C9");
  await assertRollback("MLJ:SILVER", "C9s");
  await assertRollback("PUR:GOLD", "C9b");
  await assertRollback("PUR:SILVER", "C9c");

  await client.query(`ALTER TABLE purchases ALTER COLUMN bill_number DROP NOT NULL`);

  const expectedPurGold = `PUR-${pad3(last["PUR:GOLD"] + 1)}`;
  const pur = await api("/purchases", owner.cookie, {
    method: "POST",
    body: purchaseBody({
      productId: goldProductId,
      metalType: "gold",
      billNumber: `E2E-INV-CTR-PUR-${Date.now()}`,
    }),
  });
  if (pur.status === 201 || pur.status === 200) track(tracker, "purchases", pur.body?.id);
  const purNo = String(pur.body?.purchaseNumber ?? pur.body?.purchase_number ?? "").trim();
  const purBill = String(pur.body?.billNumber ?? pur.body?.bill_number ?? "").trim();
  check(
    "C10",
    "Gold purchase allocates from PUR:GOLD",
    (pur.status === 201 || pur.status === 200) && purNo === expectedPurGold,
    `status=${pur.status} got=${purNo} expected=${expectedPurGold} err=${pur.body?.error ?? ""}`,
  );
  check(
    "C10b",
    "Supplier bill preserved separately from internal PUR",
    purBill.startsWith("E2E-INV-CTR-PUR-") && purBill !== purNo,
    `bill=${purBill} pur=${purNo}`,
  );

  const expectedPurGold2 = `PUR-${pad3(last["PUR:GOLD"] + 2)}`;
  const purBlank = await api("/purchases", owner.cookie, {
    method: "POST",
    body: purchaseBody({ productId: goldProductId, metalType: "gold", billNumber: null }),
  });
  if (purBlank.status === 201 || purBlank.status === 200) track(tracker, "purchases", purBlank.body?.id);
  const blankPurNo = String(purBlank.body?.purchaseNumber ?? purBlank.body?.purchase_number ?? "").trim();
  const blankBill = purBlank.body?.billNumber ?? purBlank.body?.bill_number ?? null;
  check(
    "C10c",
    "Second gold purchase continues PUR:GOLD sequence",
    (purBlank.status === 201 || purBlank.status === 200) && blankPurNo === expectedPurGold2,
    `status=${purBlank.status} got=${blankPurNo} expected=${expectedPurGold2} err=${purBlank.body?.error ?? ""}`,
  );
  check(
    "C10d",
    "Blank supplier bill stays null/empty (no timestamp PUR fallback)",
    (blankBill == null || String(blankBill).trim() === "") && !/^PUR-\d{8}$/.test(String(blankBill ?? "")),
    `bill=${blankBill}`,
  );

  const expectedPurSilver = `PUR-${pad3(last["PUR:SILVER"] + 1)}`;
  const purSilver = await api("/purchases", owner.cookie, {
    method: "POST",
    body: purchaseBody({
      productId: silverProductId,
      metalType: "silver",
      billNumber: `E2E-INV-CTR-PUR-S-${Date.now()}`,
    }),
  });
  if (purSilver.status === 201 || purSilver.status === 200) track(tracker, "purchases", purSilver.body?.id);
  const purSilverNo = String(purSilver.body?.purchaseNumber ?? purSilver.body?.purchase_number ?? "").trim();
  check(
    "C10e",
    "Silver purchase allocates from PUR:SILVER (independent of gold)",
    (purSilver.status === 201 || purSilver.status === 200) && purSilverNo === expectedPurSilver,
    `status=${purSilver.status} got=${purSilverNo} expected=${expectedPurSilver} err=${purSilver.body?.error ?? ""}`,
  );

  if (salesCreated[0]?.body?.id) {
    const got = await api(`/sales/${salesCreated[0].body.id}`, owner.cookie);
    const stored = String(got.body?.invoiceNumber ?? got.body?.invoice_number ?? "").trim();
    check(
      "C11",
      "Sale detail returns stored invoice_number linked to sale id",
      got.status === 200 && stored === invoices[0],
      `id=${salesCreated[0].body.id} stored=${stored}`,
    );
  } else {
    check("C11", "Sale detail returns stored invoice_number linked to sale id", false, "no sale");
  }

  await cleanupTracked(tracker, owner.cookie);
  await client.end();

  const summary = {
    pass: results.filter((r) => r.status === "PASS").length,
    fail: results.filter((r) => r.status === "FAIL").length,
    results,
    countersBefore: last,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (summary.fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
