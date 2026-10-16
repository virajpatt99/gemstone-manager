/**
 * Repeated finished products from one material lot survive an API restart (startup step 46).
 *   node scripts/test-step46-repeated-lot-restart.mjs [--dump <path>]
 *
 * Writes ONLY to a new disposable database `mlj_step46_fixture_<timestamp>` on 127.0.0.1:5432, restored from
 * the Phase 9 local drill dump (checksum verified), and drops it afterwards. The API runs from the built dist
 * on :8083 with mocked storage, so neither the shop database nor Supabase is contacted.
 * Requires PGPASSWORD for the local postgres user and a fresh `pnpm --filter @workspace/api-server build`.
 */
import { createRequire } from "node:module";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OWNER_MOBILE, OWNER_PIN } from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pg = createRequire(path.join(root, "lib", "db", "package.json"))("pg");
const apiRoot = path.join(root, "artifacts", "api-server");
const HOST = "127.0.0.1";
const PG_PORT = 5432;
const API_PORT = 8083;
const BASE = `http://${HOST}:${API_PORT}`;
const FIXTURE = `mlj_step46_fixture_${Date.now()}`;
const OLD_STEP_46 =
  "CREATE UNIQUE INDEX IF NOT EXISTS products_source_material_lot_unique ON products (source_material_lot_id) WHERE source_material_lot_id IS NOT NULL";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}
function abort(msg) {
  throw new Error(`ABORT: ${msg}`);
}

// --- Preconditions (no writes) -------------------------------------------------------------------
if (!/^mlj_step46_fixture_\d+$/.test(FIXTURE)) abort("bad fixture name");
if (!process.env.PGPASSWORD) abort("PGPASSWORD is required (local postgres only)");

const distEntry = path.join(apiRoot, "dist", "index.mjs");
if (!fs.existsSync(distEntry)) abort("api-server dist missing; run pnpm --filter @workspace/api-server build");
const dist = fs.readFileSync(distEntry, "utf8");
check("dist_has_step_46_fix", !dist.includes("CREATE UNIQUE INDEX IF NOT EXISTS products_source_material_lot_unique"));
if (failed) abort("dist predates the step 46 fix; rebuild the api-server first");

const dumpArg = process.argv.indexOf("--dump");
const drillRecord = JSON.parse(fs.readFileSync(path.join(root, "scripts", "output", "phase9-local-restore-drill.json"), "utf8").replace(/^\uFEFF/, ""));
const dumpPath = path.resolve(root, dumpArg > -1 ? process.argv[dumpArg + 1] : drillRecord.backupFile);
const sha = createHash("sha256").update(fs.readFileSync(dumpPath)).digest("hex").toUpperCase();
check("dump_checksum_matches_drill_record", sha === drillRecord.sha256, path.basename(dumpPath));
if (sha !== drillRecord.sha256) abort("dump checksum mismatch");

const pgBin = ["C:\\Program Files\\PostgreSQL\\17\\bin\\pg_restore.exe"].find((p) => fs.existsSync(p)) ?? "pg_restore";

async function healthz() {
  try {
    const res = await fetch(`${BASE}/api/healthz`);
    return { ok: res.ok, body: await res.json().catch(() => null) };
  } catch {
    return { ok: false, body: null };
  }
}
if ((await healthz()).body) abort(`port ${API_PORT} is already serving an API`);

// --- API process on the fixture --------------------------------------------------------------------
const logDir = path.join(root, "scripts", "output");
const apiEnv = { ...process.env };
for (const k of Object.keys(apiEnv)) if (k === "DATABASE_URL" || k.startsWith("BUSINESS_REF_") || k === "STAGING_AUDIT_DATABASE_URL") delete apiEnv[k];
Object.assign(apiEnv, {
  GEMSTONE_LOCAL_API: "1",
  DATABASE_URL: `postgresql://postgres@${HOST}:${PG_PORT}/${FIXTURE}`,
  PORT: String(API_PORT),
  STORAGE_MOCK: "1",
  SUPABASE_URL: `http://${HOST}:9`,
  SUPABASE_SERVICE_ROLE_KEY: "fixture-storage-mock",
  SESSION_SECRET: randomUUID(),
});

function stopApi(child) {
  if (!child?.pid) return;
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGTERM");
  } catch {
    /* already stopped */
  }
}

async function startApi(label) {
  const logPath = path.join(logDir, `phase12-step46-api-${label}.log`);
  const fd = fs.openSync(logPath, "w");
  const child = spawn(process.execPath, [path.join(apiRoot, "scripts", "run.mjs")], {
    cwd: apiRoot,
    env: apiEnv,
    stdio: ["ignore", fd, fd],
    windowsHide: true,
  });
  fs.closeSync(fd);
  let exited = null;
  child.on("exit", (code) => { exited = code; });
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const h = await healthz();
    if (h.ok) {
      if (h.body?.database !== FIXTURE) {
        stopApi(child);
        abort(`API on :${API_PORT} reports database=${h.body?.database}, expected ${FIXTURE}`);
      }
      return { child, logPath, ready: true };
    }
    if (exited !== null) return { child, logPath, ready: false, exitCode: exited };
    await new Promise((r) => setTimeout(r, 1000));
  }
  stopApi(child);
  return { child, logPath, ready: false, exitCode: "timeout" };
}

let cookie = "";
async function api(p, opts = {}) {
  const res = await fetch(`${BASE}/api${p}`, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(opts.headers ?? {}) },
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

function materialLine(net, description) {
  const rate = 65000;
  return {
    intakeType: "material", metalType: "gold", purity: "22K", pcs: 1,
    netWeight: String(net), grossWeight: String(net + 0.01), metalRate: String(rate), metalValue: rate * net,
    makingChargeType: "fixed", makingChargeValue: "0", makingChargeAmount: 0, gstAmount: 0,
    lineTotal: rate * net, description, item_type_key: "jhumka",
  };
}
async function purchaseLot(net, label) {
  const line = materialLine(net, `P12-${label}`);
  const res = await api("/purchases", {
    method: "POST",
    body: JSON.stringify({
      purchaseDate: new Date().toISOString().split("T")[0],
      supplierName: `P12-${label} Seller`,
      totalAmount: line.lineTotal, gstAmount: 0, amountPaid: line.lineTotal, items: [line],
    }),
  });
  return { status: res.status, lotId: res.body?.items?.[0]?.material_lot_id };
}
const finishedProduct = (source, weight, itemTypeKey) =>
  api("/material-finished-products", {
    method: "POST",
    body: JSON.stringify({ ...source, item_type_key: itemTypeKey, metal_type: "gold", purity: "22K", weight, quantity: 1 }),
  });

// --- Run -----------------------------------------------------------------------------------------
const admin = new pg.Client({ host: HOST, port: PG_PORT, user: "postgres", database: "postgres" });
let fx = null;
let api1 = null;
let api2 = null;
let created = false;
try {
  await admin.connect();
  const { rows: [who] } = await admin.query("SELECT current_database() AS db, host(inet_server_addr()) AS addr, inet_server_port() AS port");
  check("admin_identity", who.db === "postgres" && who.addr === HOST && who.port === PG_PORT, `${who.db}@${who.addr}:${who.port}`);
  if (who.addr !== HOST || who.port !== PG_PORT) abort("admin connection is not local postgres");
  if ((await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [FIXTURE])).rowCount) abort(`${FIXTURE} exists`);
  await admin.query(`CREATE DATABASE ${FIXTURE}`);
  created = true;
  console.log(`fixture_created: ${FIXTURE}`);

  const restore = spawnSync(pgBin, ["-h", HOST, "-p", String(PG_PORT), "-U", "postgres", "--dbname", FIXTURE,
    "--no-owner", "--no-privileges", "--single-transaction", "--exit-on-error", dumpPath], { encoding: "utf8" });
  check("fixture_restored", restore.status === 0, restore.stderr?.trim().split("\n")[0] ?? "");
  if (restore.status !== 0) abort("restore failed");

  fx = new pg.Client({ host: HOST, port: PG_PORT, user: "postgres", database: FIXTURE });
  await fx.connect();
  const { rows: [fxWho] } = await fx.query("SELECT current_database() AS db, host(inet_server_addr()) AS addr");
  if (fxWho.db !== FIXTURE || fxWho.addr !== HOST) abort("fixture identity mismatch");

  api1 = await startApi("first-boot");
  check("first_boot_ready", api1.ready, `exit=${api1.exitCode ?? "-"}`);
  if (!api1.ready) abort("first boot failed");
  check("healthz_reports_fixture", (await healthz()).body?.database === FIXTURE, FIXTURE);

  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile: OWNER_MOBILE, pin: OWNER_PIN }),
  });
  cookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  check("owner_login", login.status === 200 && !!cookie, `status=${login.status}`);
  if (!cookie) abort("owner login failed on fixture");

  // Purchase lot -> two finished products.
  const lotA = await purchaseLot(10, "LotA");
  check("lot_a_purchased", lotA.status === 201 && !!lotA.lotId, `lot=${lotA.lotId}`);
  const a1 = await finishedProduct({ materialLotId: lotA.lotId }, 4, "haar");
  const a2 = await finishedProduct({ materialLotId: lotA.lotId }, 3, "vinti");
  check("lot_a_first_product_201", a1.status === 201 && a1.body?.source_material_lot_id === lotA.lotId, `id=${a1.body?.id}`);
  check("lot_a_second_product_201", a2.status === 201 && a2.body?.source_material_lot_id === lotA.lotId, `id=${a2.body?.id}`);
  const lotAAfter = await api(`/material-stock/${lotA.lotId}`);
  check("lot_a_partially_consumed_3g_left", lotAAfter.body?.status === "partially_consumed" && parseFloat(lotAAfter.body?.remaining_net_weight) === 3);
  const lotAProducts = (lotAAfter.body?.products_from_lot ?? []).map((p) => p.id);
  check("lot_a_detail_lists_both_products", [a1.body?.id, a2.body?.id].every((id) => lotAProducts.includes(id)), `products=${lotAProducts.join(",")}`);
  const overA = await finishedProduct({ materialLotId: lotA.lotId }, 5, "vinti");
  check("lot_a_over_consumption_rejected", overA.status === 400);

  // Refinement -> resulting lot -> two products; step 41 keeps one resulting product per refinement.
  const lotB = await purchaseLot(12, "LotB");
  const refine = await api("/material-refinements", {
    method: "POST",
    body: JSON.stringify({ materialLotId: lotB.lotId, inputWeight: 12, outputWeight: 11.5, outputPurity: "22K" }),
  });
  const refinementId = refine.body?.id;
  const resultingLotId = refine.body?.resultingMaterialLot?.id ?? refine.body?.resulting_material_lot?.id;
  check("refinement_created", refine.status === 201 && !!resultingLotId, `refinement=${refinementId} resultingLot=${resultingLotId}`);
  const r1 = await finishedProduct({ refinementId }, 5, "haar");
  const r2 = await finishedProduct({ refinementId }, 4, "vinti");
  check("refinement_first_product_201", r1.status === 201 && r1.body?.source_material_lot_id === resultingLotId, `id=${r1.body?.id}`);
  check("refinement_second_product_201", r2.status === 201 && r2.body?.source_material_lot_id === resultingLotId, `id=${r2.body?.id}`);
  const { rows: [ref] } = await fx.query("SELECT resulting_product_id FROM material_refinements WHERE id = $1", [refinementId]);
  check("refinement_keeps_first_resulting_product", ref?.resulting_product_id === r1.body?.id, `resulting_product_id=${ref?.resulting_product_id}`);

  const { rows: shared } = await fx.query(
    "SELECT source_material_lot_id AS lot, count(*)::int AS n FROM products WHERE source_material_lot_id = ANY($1::int[]) GROUP BY 1 ORDER BY 1",
    [[lotA.lotId, resultingLotId]],
  );
  check("two_lots_each_shared_by_two_products", shared.length === 2 && shared.every((r) => r.n === 2), JSON.stringify(shared));

  // The pre-fix step 46 DDL now fails on this data (rolled back; proves the old boot would abort).
  let oldStepError = null;
  await fx.query("BEGIN");
  try {
    await fx.query(OLD_STEP_46);
  } catch (err) {
    oldStepError = err;
  } finally {
    await fx.query("ROLLBACK");
  }
  check("old_step_46_would_abort_boot", oldStepError?.code === "23505", oldStepError?.code ?? "no error");

  // Restart: the full 117-step startup must succeed with the repeated lot links in place.
  stopApi(api1.child);
  api1 = null;
  for (let i = 0; i < 30 && (await healthz()).body; i++) await new Promise((r) => setTimeout(r, 500));
  api2 = await startApi("restart");
  check("restart_ready_with_repeated_lot_links", api2.ready, `exit=${api2.exitCode ?? "-"}`);
  const restartLog = fs.readFileSync(api2.logPath, "utf8");
  check("restart_log_schema_complete", restartLog.includes("Schema initialization complete") && !restartLog.includes("Startup schema initialization failed"));
  const { rowCount: lotIndex } = await fx.query("SELECT 1 FROM pg_indexes WHERE indexname = 'products_source_material_lot_unique'");
  check("lot_index_absent_after_boot", lotIndex === 0);
  const { rowCount: step41Index } = await fx.query("SELECT 1 FROM pg_indexes WHERE indexname = 'material_refinements_resulting_product_unique'");
  check("step_41_index_present_after_boot", step41Index === 1);

  // Read-only precheck on the fixture: repeated lot links are not a blocker.
  const pre = spawnSync(process.execPath, [path.join(root, "scripts", "staging-schema-precheck-readonly.mjs")], {
    env: { ...apiEnv, STAGING_AUDIT_DATABASE_URL: apiEnv.DATABASE_URL }, encoding: "utf8",
  });
  check("precheck_ok_on_fixture", pre.status === 0 && pre.stdout.includes("PRECHECK_OK") && !pre.stdout.includes("source_material_lot"), `exit=${pre.status}`);
} finally {
  stopApi(api1?.child);
  stopApi(api2?.child);
  await fx?.end().catch(() => undefined);
  if (created) {
    await new Promise((r) => setTimeout(r, 1000));
    await admin.query(`DROP DATABASE IF EXISTS ${FIXTURE} WITH (FORCE)`);
    const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [FIXTURE]);
    check("fixture_dropped", rowCount === 0, FIXTURE);
  }
  await admin.end().catch(() => undefined);
}

if (failed) {
  console.error(`\n${failed} step 46 repeated-lot check(s) failed`);
  process.exit(1);
}
console.log("\nAll step 46 repeated-lot restart checks passed");
