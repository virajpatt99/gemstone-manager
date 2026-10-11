import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureE2eOwnerOnPool } from "./ensure-e2e-owner-bizref-verify.mjs";
import { runApiBizrefAlignmentProbe } from "./lib/api-bizref-alignment-probe.mjs";
import { ensureBizrefVerifyApi, fetchApiHealthz } from "./lib/ensure-bizref-verify-api.mjs";
import { describeWindowsListenPort } from "./lib/win32-port-listener.mjs";
import {
  connectionStringForLocalPool,
  parseRequireIsolatedClone,
  resolveBusinessRefLocalUrl,
  safeDatabaseTargetSummary,
} from "./lib/business-ref-local-db.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");

const requireIsolated = parseRequireIsolatedClone();
const { url: baseUrl, connectionSource } = resolveBusinessRefLocalUrl({ requireIsolated });
const connectionString = connectionStringForLocalPool(baseUrl);
const target = safeDatabaseTargetSummary(baseUrl);

console.log(`connectionSource: ${connectionSource}`);
console.log(`databaseTarget: ${JSON.stringify(target)}`);

const listener = describeWindowsListenPort(8080);
if (listener) {
  console.log(`port_8080_listener: PID ${listener.pid} (${listener.processName})`);
}
const ensured = await ensureBizrefVerifyApi({ allowRestart: true });
console.log(`ensure_api: ${ensured.action}`);
const healthz = await fetchApiHealthz();
if (!healthz.ok) {
  console.error(`healthz: FAIL status=${healthz.status}`);
  process.exit(1);
}
console.log(`healthz: PASS database=${healthz.body?.database ?? "(none)"}`);

const pool = new pg.Pool({ connectionString, max: 2 });
try {
  const dbName = await pool.query("SELECT current_database() AS db");
  if (dbName.rows[0]?.db !== "gemstone_bizref_verify") {
    console.error(`pg_database_name: FAIL ${dbName.rows[0]?.db}`);
    process.exit(1);
  }
    console.log("pg_database_name: PASS gemstone_bizref_verify");

    await ensureE2eOwnerOnPool(pool);
    await runApiBizrefAlignmentProbe(pool);
  console.log("api_local_db_alignment: PASS");
} finally {
  await pool.end();
}
