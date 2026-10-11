/**
 * Local-only sequence smoke (product + purchase + material opening) via API.
 *
 *   .\scripts\run-business-ref-sequence-smoke-e2e.ps1
 *
 * Requires API on 127.0.0.1:8080 backed by gemstone_bizref_verify (not Supabase).
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureE2eOwnerOnPool } from "./ensure-e2e-owner-bizref-verify.mjs";
import { runApiBizrefAlignmentProbe } from "./lib/api-bizref-alignment-probe.mjs";
import { ensureBizrefVerifyApi, fetchApiHealthz } from "./lib/ensure-bizref-verify-api.mjs";
import { describeWindowsListenPort, EXPECTED_BIZREF_DB } from "./lib/win32-port-listener.mjs";
import {
  api,
  createTracker,
  e2eMobile,
  e2eName,
  E2E_PREFIX,
  loginOwner,
  track,
} from "./e2e-helpers.mjs";
import {
  assertLocalBizrefDatabaseUrl,
  connectionStringForLocalPool,
  parseRequireIsolatedClone,
  resolveBusinessRefLocalUrl,
  safeDatabaseTargetSummary,
} from "./lib/business-ref-local-db.mjs";
import { loadLocalBizrefEnv } from "./lib/load-local-bizref-env.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
loadLocalBizrefEnv(root);
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");

const requireIsolated = parseRequireIsolatedClone();
const cleanupAfter = process.argv.includes("--cleanup");
const cleanupStaleOnly = process.argv.includes("--cleanup-stale-only");
const noEnsureApi = process.argv.includes("--no-ensure-api");
const ensureApi = requireIsolated && !noEnsureApi;

function resolveLocalConnection() {
  const { url: baseUrl, connectionSource } = resolveBusinessRefLocalUrl({ requireIsolated });
  assertLocalBizrefDatabaseUrl(baseUrl);
  const connectionString = connectionStringForLocalPool(baseUrl);
  return { baseUrl, connectionSource, connectionString };
}

async function assertHealthz() {
  const healthz = await fetchApiHealthz();
  if (!healthz.ok) {
    throw new Error(`healthz status ${healthz.status} — start local API on port 8080`);
  }
  if (healthz.body?.database && healthz.body.database !== EXPECTED_BIZREF_DB) {
    throw new Error(
      `healthz database=${healthz.body.database} — expected ${EXPECTED_BIZREF_DB} on :8080`,
    );
  }
  return healthz;
}

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

/** Matches e2e-purchases.mjs so server pricing validation accepts the payload. */
function purchaseLineItem(intakeType, overrides = {}) {
  const defaultRate = 65000;
  const net = overrides.net ?? 0.12;
  const pcs = overrides.pcs ?? 1;
  const rate = overrides.rate ?? defaultRate;
  const metalValue = rate * net * pcs;
  const making = overrides.making ?? 0;
  const taxable = metalValue + making;
  const gstRate = overrides.gstRate ?? 0;
  const gst = taxable * gstRate;
  const lineTotal = taxable + gst;
  return {
    intakeType,
    metalType: overrides.metal ?? "gold",
    purity: overrides.purity ?? "22K",
    pcs,
    netWeight: String(net),
    grossWeight: String(net + 0.01),
    metalRate: String(rate),
    metalValue,
    makingChargeType: "fixed",
    makingChargeValue: "0",
    makingChargeAmount: making,
    gstAmount: gst,
    lineTotal,
    description: overrides.description,
    item_type_key: overrides.itemTypeKey,
    productId: overrides.productId,
    newProduct: overrides.newProduct,
    ...overrides.extra,
  };
}

/** Register prior probe / partial smoke rows (any `E2E-%` prefix) not already in tracker. */
async function discoverStaleE2eArtifacts(pool, tracker) {
  const productIds = new Set(tracker.products);
  const purchaseIds = new Set(tracker.purchases);
  const lotIds = new Set(tracker.materialLots);

  const prods = await pool.query(`SELECT id FROM products WHERE name LIKE 'E2E-%'`);
  for (const row of prods.rows) {
    if (!productIds.has(row.id)) track(tracker, "products", row.id);
  }

  const purs = await pool.query(
    `SELECT id FROM purchases WHERE supplier_name LIKE 'E2E-%' OR bill_number LIKE 'E2E-%'`,
  );
  for (const row of purs.rows) {
    if (!purchaseIds.has(row.id)) track(tracker, "purchases", row.id);
  }

  const linkedLots = await pool.query(
    `SELECT DISTINCT msl.id
     FROM material_stock_lots msl
     INNER JOIN purchases p ON p.id = msl.purchase_id
     WHERE p.supplier_name LIKE 'E2E-%' OR p.bill_number LIKE 'E2E-%'`,
  );
  for (const row of linkedLots.rows) {
    if (row.id != null && !lotIds.has(row.id)) track(tracker, "materialLots", row.id);
  }

  const orphanLots = await pool.query(
    `SELECT id FROM material_stock_lots
     WHERE material_name LIKE 'E2E-%'
        OR COALESCE(notes, '') LIKE 'E2E-%'`,
  );
  for (const row of orphanLots.rows) {
    if (!lotIds.has(row.id)) track(tracker, "materialLots", row.id);
  }
}

async function cleanupTracked(pool, tracker) {
  const purchaseIds = [...new Set(tracker.purchases)];
  const productIds = [...new Set(tracker.products)];
  const lotIds = [...new Set(tracker.materialLots)];

  for (const purchaseId of purchaseIds) {
    await pool.query(
      "DELETE FROM material_lot_movements WHERE entity_type = 'purchase' AND entity_id = $1",
      [purchaseId],
    );
    await pool.query(
      "DELETE FROM stock_movements WHERE entity_type = 'purchase' AND entity_id = $1",
      [purchaseId],
    );
    await pool.query("DELETE FROM purchase_payments WHERE purchase_id = $1", [purchaseId]);
    await pool.query(
      "DELETE FROM material_lot_movements WHERE material_lot_id IN (SELECT id FROM material_stock_lots WHERE purchase_id = $1)",
      [purchaseId],
    );
    await pool.query(
      "DELETE FROM material_adjustments WHERE material_lot_id IN (SELECT id FROM material_stock_lots WHERE purchase_id = $1)",
      [purchaseId],
    );
    await pool.query(
      "DELETE FROM material_opening_records WHERE material_lot_id IN (SELECT id FROM material_stock_lots WHERE purchase_id = $1)",
      [purchaseId],
    );
    await pool.query("DELETE FROM material_stock_lots WHERE purchase_id = $1", [purchaseId]);
    await pool.query("DELETE FROM purchase_items WHERE purchase_id = $1", [purchaseId]);
    await pool.query("DELETE FROM purchases WHERE id = $1", [purchaseId]);
  }

  for (const lotId of lotIds) {
    await pool.query("DELETE FROM material_lot_movements WHERE material_lot_id = $1", [lotId]);
    await pool.query("DELETE FROM material_adjustments WHERE material_lot_id = $1", [lotId]);
    await pool.query("DELETE FROM material_opening_records WHERE material_lot_id = $1", [lotId]);
    await pool.query("DELETE FROM material_stock_lots WHERE id = $1", [lotId]);
  }

  for (const productId of productIds) {
    await pool.query("DELETE FROM stock_movements WHERE product_id = $1", [productId]);
    await pool.query("DELETE FROM opening_stock_records WHERE product_id = $1", [productId]);
    await pool.query("DELETE FROM products WHERE id = $1", [productId]);
  }
}

async function main() {
  const { baseUrl, connectionSource } = resolveLocalConnection();
  const connectionString = connectionStringForLocalPool(
    process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim() || baseUrl,
  );
  const target = safeDatabaseTargetSummary(baseUrl);
  console.log(`connectionSource: ${connectionSource}`);
  console.log(`databaseTarget: ${JSON.stringify(target)}`);
  console.log(`e2ePrefix: ${E2E_PREFIX}`);

  const pool = new pg.Pool({ connectionString, max: 4 });
  try {
    const dbName = await pool.query("SELECT current_database() AS db");
    check(
      "pg_database_name",
      dbName.rows[0]?.db === "gemstone_bizref_verify",
      String(dbName.rows[0]?.db ?? ""),
    );
    if (dbName.rows[0]?.db !== "gemstone_bizref_verify") {
      throw new Error("Abort: not connected to gemstone_bizref_verify");
    }

    const portListener = describeWindowsListenPort(8080);
    if (portListener) {
      console.log(
        `port_8080_listener: PID ${portListener.pid} (${portListener.processName}) cmd=${portListener.commandLine}`,
      );
    } else {
      console.log("port_8080_listener: none");
    }

    if (ensureApi) {
      const ensured = await ensureBizrefVerifyApi({ allowRestart: true });
      console.log(`ensure_api: ${ensured.action} healthz.database=${ensured.healthz.body?.database ?? ""}`);
      check("ensure_api_aligned", ensured.healthz.body?.database === EXPECTED_BIZREF_DB);
      if (ensured.healthz.body?.database !== EXPECTED_BIZREF_DB) process.exit(1);
    }

    const healthz = await assertHealthz();
    check("healthz_200", true);
    if (healthz.body?.database) {
      check("healthz_database", healthz.body.database === EXPECTED_BIZREF_DB, healthz.body.database);
    }

    await ensureE2eOwnerOnPool(pool);

    if (cleanupStaleOnly) {
      const tracker = createTracker();
      await discoverStaleE2eArtifacts(pool, tracker);
      const tracked = {
        products: [...new Set(tracker.products)],
        purchases: [...new Set(tracker.purchases)],
        materialLots: [...new Set(tracker.materialLots)],
      };
      console.log("Stale E2E-% cleanup targets:");
      console.log(JSON.stringify(tracked, null, 2));
      await cleanupTracked(pool, tracker);
      for (const id of tracked.products) {
        const r = await pool.query("SELECT 1 FROM products WHERE id = $1", [id]);
        check(`cleanup_product_removed_${id}`, r.rowCount === 0);
      }
      for (const id of tracked.purchases) {
        const r = await pool.query("SELECT 1 FROM purchases WHERE id = $1", [id]);
        check(`cleanup_purchase_removed_${id}`, r.rowCount === 0);
      }
      for (const id of tracked.materialLots) {
        const r = await pool.query("SELECT 1 FROM material_stock_lots WHERE id = $1", [id]);
        check(`cleanup_lot_removed_${id}`, r.rowCount === 0);
      }
      const leftover = await pool.query(
        "SELECT COUNT(*)::int AS c FROM products WHERE name LIKE 'E2E-%'",
      );
      check("no_e2e_products_left", leftover.rows[0]?.c === 0, `count=${leftover.rows[0]?.c}`);
      if (failed) process.exit(1);
      console.log("\nStale E2E cleanup complete");
      return;
    }

    const owner = await loginOwner();
    check("owner_login", owner.status === 200);
    if (owner.status !== 200) process.exit(1);

    const cookie = owner.cookie;
    await runApiBizrefAlignmentProbe(pool);
    check("api_local_db_alignment", true);

    const tracker = createTracker();

    const productRes = await api("/products", cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Seq smoke ring"),
        category: "rings",
        item_type_key: "vinti",
        metal_type: "gold",
        purity: "22K",
        weight: "4.500",
        quantity: 0,
      }),
    });
    check("product_create_201", productRes.status === 201, `status=${productRes.status}`);
    const productId = productRes.body?.id;
    if (productId) track(tracker, "products", productId);
    const displayCode = productRes.body?.displayCode ?? productRes.body?.display_code;
    check("product_display_code_gr", /^GR\d{4,}$/.test(String(displayCode ?? "")));

    const concurrent = await Promise.all(
      [1, 2, 3].map((n) =>
        api("/products", cookie, {
          method: "POST",
          body: JSON.stringify({
            name: e2eName(`Concurrent ring ${n}`),
            category: "rings",
            item_type_key: "vinti",
            metal_type: "gold",
            purity: "22K",
            weight: "2.000",
            quantity: 0,
          }),
        }),
      ),
    );
    const concurrentCodes = [];
    for (const r of concurrent) {
      check("concurrent_product_201", r.status === 201, `status=${r.status}`);
      const id = r.body?.id;
      if (id) track(tracker, "products", id);
      const code = r.body?.displayCode ?? r.body?.display_code;
      if (code) concurrentCodes.push(String(code));
    }
    const uniqueCodes = new Set(concurrentCodes);
    check(
      "concurrent_distinct_gr_codes",
      concurrentCodes.length === 3 && uniqueCodes.size === 3,
      concurrentCodes.join(","),
    );
    check(
      "concurrent_gr_format",
      concurrentCodes.every((c) => /^GR\d{4,}$/.test(c)),
      concurrentCodes.join(","),
    );

    const materialLine = purchaseLineItem("material", {
      net: 2,
      description: e2eName("Material line"),
    });
    const finishedLine = purchaseLineItem("finished", {
      net: 3,
      itemTypeKey: "chain",
      newProduct: {
        name: e2eName("Finished chain"),
        item_type_key: "chain",
        category: "chains",
        purity: "22K",
        weight: 3,
        gross_weight: 3.01,
        metal_type: "gold",
      },
    });
    const purchaseTotal = materialLine.lineTotal + finishedLine.lineTotal;
    const purchaseGst = materialLine.gstAmount + finishedLine.gstAmount;

    const purchaseRes = await api("/purchases", cookie, {
      method: "POST",
      body: JSON.stringify({
        billNumber: e2eName("BILL"),
        purchaseDate: new Date().toISOString().slice(0, 10),
        supplierName: e2eName("Supplier"),
        supplierMobile: e2eMobile("9"),
        totalAmount: purchaseTotal,
        gstAmount: purchaseGst,
        amountPaid: purchaseTotal,
        paymentMethod: "cash",
        items: [materialLine, finishedLine],
      }),
    });
    check(
      "purchase_create",
      purchaseRes.status === 201,
      `status=${purchaseRes.status}${purchaseRes.status !== 201 ? ` body=${JSON.stringify(purchaseRes.body)}` : ""}`,
    );
    const purchaseId = purchaseRes.body?.id;
    if (purchaseId) track(tracker, "purchases", purchaseId);
    const purchaseNumber = purchaseRes.body?.purchase_number ?? purchaseRes.body?.purchaseNumber;
    check("purchase_number_pur", /^PUR-\d{4,}$/.test(String(purchaseNumber ?? "")));

    let lotCode = null;
    let lotId = null;
    const items = purchaseRes.body?.items ?? [];
    for (const it of items) {
      const pid = it.product_id ?? it.productId;
      if (pid) track(tracker, "products", pid);
    }
    const materialItem = items.find(
      (it) => it.intake_type === "material" || it.intakeType === "material",
    );
    if (materialItem?.material_lot_id ?? materialItem?.materialLotId) {
      lotId = materialItem.material_lot_id ?? materialItem.materialLotId;
      track(tracker, "materialLots", lotId);
      const lotGet = await api(`/material-stock/${lotId}`, cookie);
      lotCode = lotGet.body?.lot_code ?? lotGet.body?.lotCode;
    }
    check(
      "lot_code_linked",
      lotCode != null && String(lotCode).startsWith(`LOT-${purchaseNumber}-`),
      String(lotCode ?? ""),
    );

    if (purchaseId) {
      const pgPur = await pool.query(
        "SELECT purchase_number FROM purchases WHERE id = $1",
        [purchaseId],
      );
      const pgPurNum = pgPur.rows[0]?.purchase_number;
      check(
        "pg_purchase_number_matches_api",
        pgPurNum === purchaseNumber,
        `pg=${pgPurNum ?? ""} api=${purchaseNumber ?? ""}`,
      );
    }
    if (lotId) {
      const pgLot = await pool.query(
        "SELECT lot_code FROM material_stock_lots WHERE id = $1",
        [lotId],
      );
      const pgLotCode = pgLot.rows[0]?.lot_code;
      check(
        "pg_lot_code_matches_api",
        pgLotCode === lotCode,
        `pg=${pgLotCode ?? ""} api=${lotCode ?? ""}`,
      );
    }

    const openingRes = await api("/material-opening", cookie, {
      method: "POST",
      body: JSON.stringify({
        metalType: "gold",
        purity: "22K",
        openingWeight: "1.500",
        materialName: e2eName("Opening material"),
        reason: e2eName("Sequence smoke opening"),
      }),
    });
    check(
      "material_opening_ok",
      openingRes.status === 201 || openingRes.status === 200,
      `status=${openingRes.status}`,
    );
    const openingLotId =
      openingRes.body?.material_lot_id ??
      openingRes.body?.lot?.id ??
      openingRes.body?.id;
    if (openingLotId) track(tracker, "materialLots", openingLotId);
    let orphanLot =
      openingRes.body?.lot?.lot_code ??
      openingRes.body?.lot?.lotCode ??
      openingRes.body?.lot_code;
    if (!orphanLot && openingLotId) {
      const lotGet = await api(`/material-stock/${openingLotId}`, cookie);
      orphanLot = lotGet.body?.lot_code ?? lotGet.body?.lotCode;
    }
    check("orphan_lot_code", /^LOT-\d{3,}$/.test(String(orphanLot ?? "")));
    if (openingLotId) {
      const pgOrphan = await pool.query(
        "SELECT lot_code FROM material_stock_lots WHERE id = $1",
        [openingLotId],
      );
      const pgOrphanCode = pgOrphan.rows[0]?.lot_code;
      check(
        "pg_orphan_lot_matches_api",
        pgOrphanCode === orphanLot,
        `pg=${pgOrphanCode ?? ""} api=${orphanLot ?? ""}`,
      );
    }

    const listRes = await api("/products", cookie);
    check("products_list_200", listRes.status === 200, `status=${listRes.status}`);
    check(
      "products_list_includes_new",
      Array.isArray(listRes.body) && listRes.body.some((p) => p.id === productId),
    );

    const pgNames = await pool.query(
      "SELECT COUNT(*)::int AS c FROM products WHERE name LIKE $1",
      [`${E2E_PREFIX}%`],
    );
    check("pg_e2e_prefix_rows", pgNames.rows[0]?.c >= 5, `count=${pgNames.rows[0]?.c}`);

    console.log("\nCreated E2E-prefixed rows (names like `" + E2E_PREFIX + " …`):");
    console.log(
      JSON.stringify(
        {
          tracker,
          displayCode,
          purchaseNumber,
          lotCode,
          orphanLot,
          concurrentCodes,
        },
        null,
        2,
      ),
    );

    if (cleanupAfter) {
      await discoverStaleE2eArtifacts(pool, tracker);
      const tracked = {
        products: [...new Set(tracker.products)],
        purchases: [...new Set(tracker.purchases)],
        materialLots: [...new Set(tracker.materialLots)],
      };
      console.log("\nCleanup targets (current run + stale E2E-% artifacts):");
      console.log(JSON.stringify(tracked, null, 2));
      await cleanupTracked(pool, tracker);
      for (const id of tracked.products) {
        const r = await pool.query("SELECT 1 FROM products WHERE id = $1", [id]);
        check(`cleanup_product_removed_${id}`, r.rowCount === 0);
      }
      for (const id of tracked.purchases) {
        const r = await pool.query("SELECT 1 FROM purchases WHERE id = $1", [id]);
        check(`cleanup_purchase_removed_${id}`, r.rowCount === 0);
      }
      for (const id of tracked.materialLots) {
        const r = await pool.query("SELECT 1 FROM material_stock_lots WHERE id = $1", [id]);
        check(`cleanup_lot_removed_${id}`, r.rowCount === 0);
      }
      console.log("\n--cleanup: removed tracked smoke rows from gemstone_bizref_verify");
    } else {
      console.log(
        "\nCleanup: re-run with --cleanup to delete tracked ids from local verify DB, or delete rows WHERE name LIKE '" +
          E2E_PREFIX +
          "%'",
      );
    }

    if (failed) process.exit(1);
    console.log("\nAll business reference sequence smoke checks passed");
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  const msg = e?.message ?? String(e);
  if (e?.code === "28P01" || /password authentication failed/i.test(msg)) {
    console.error(
      `${msg}\nHint: local E2E uses Windows PostgreSQL 17 (postgres@127.0.0.1), not Supabase .env DATABASE_URL. Re-enter the install password, or set GEMSTONE_LOCAL_PGPASSWORD in gitignored .env.local.`,
    );
  } else {
    console.error(msg);
  }
  process.exit(1);
});
