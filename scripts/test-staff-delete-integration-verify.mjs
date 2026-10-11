/**
 * Staff DELETE integration test — gemstone_bizref_verify only, dedicated API port 8081.
 * Does not use or modify Supabase (:8080 untouched).
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureE2eOwnerOnPool } from "./ensure-e2e-owner-bizref-verify.mjs";
import {
  assertLocalBizrefDatabaseUrl,
  connectionStringForLocalPool,
  LOCAL_BIZREF_DB_NAME,
  parseRequireIsolatedClone,
  resolveBusinessRefLocalUrl,
} from "./lib/business-ref-local-db.mjs";
import { loadLocalBizrefEnv } from "./lib/load-local-bizref-env.mjs";
import {
  spawnIsolatedVerifyApi,
  stopIsolatedVerifyApi,
} from "./lib/spawn-isolated-verify-api.mjs";
import { OWNER_MOBILE, OWNER_PIN } from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const pg = requireDb("pg");

const TEST_PORT = 8081;
const RUN = Date.now();
const workerMobile = `9${String(RUN).slice(-9)}`;
const managerMobile = `8${String(RUN).slice(-9)}`;
const worker2Mobile = `7${String(RUN).slice(-9)}`;

const fixtures = {
  userIds: [],
  auditIds: [],
  attendanceIds: [],
};

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

async function assertVerifyPool(pool) {
  const { rows } = await pool.query("SELECT current_database() AS db, inet_server_addr()::text AS host");
  const db = rows[0]?.db;
  const host = rows[0]?.host ?? "";
  if (db !== LOCAL_BIZREF_DB_NAME) {
    throw new Error(`ABORT: PG pool database=${db}, expected ${LOCAL_BIZREF_DB_NAME}`);
  }
  if (host && !host.startsWith("127.0.0.1") && host !== "::1/128" && host !== "") {
    throw new Error(`ABORT: PG pool host=${host}, expected localhost`);
  }
  console.log(`pg_target: PASS ${LOCAL_BIZREF_DB_NAME} @ localhost`);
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

async function apiDelete(base, path, cookie) {
  const res = await fetch(`${base}/api${path}`, {
    method: "DELETE",
    headers: cookie ? { Cookie: cookie } : {},
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

async function apiPostUser(base, cookie, payload) {
  const res = await fetch(`${base}/api/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

async function sessionCountForUser(pool, userId) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS c FROM session WHERE (sess->'user'->>'id') = $1`,
    [String(userId)],
  );
  return rows[0]?.c ?? 0;
}

async function cleanupFixtures(pool) {
  for (const id of fixtures.attendanceIds) {
    await pool.query("DELETE FROM attendance WHERE id = $1", [id]).catch(() => undefined);
  }
  for (const id of fixtures.auditIds) {
    await pool.query("DELETE FROM audit_logs WHERE id = $1", [id]).catch(() => undefined);
  }
  for (const id of fixtures.userIds) {
    await pool.query("DELETE FROM attendance WHERE user_id = $1", [id]).catch(() => undefined);
    await pool.query("DELETE FROM session WHERE (sess->'user'->>'id') = $1", [String(id)]).catch(() => undefined);
    await pool.query("DELETE FROM users WHERE id = $1 AND role <> 'owner'", [id]).catch(() => undefined);
  }
    await pool
    .query("DELETE FROM users WHERE mobile = ANY($1::text[])", [
      [workerMobile, managerMobile, worker2Mobile, `6${String(RUN).slice(-9)}`],
    ])
    .catch(() => undefined);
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
  assertLocalBizrefDatabaseUrl(baseUrl);
  const connectionString = connectionStringForLocalPool(
    process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim() || baseUrl,
  );

  const pool = new pg.Pool({ connectionString, max: 4 });
  let apiPid = null;
  let apiBase = null;

  try {
    console.log("stage: assert PostgreSQL target (gemstone_bizref_verify @ localhost)");
    await assertVerifyPool(pool);

    console.log("stage: check shop API :8080 (read-only, not modified)");
    const health8080 = await fetch("http://127.0.0.1:8080/api/healthz").catch(() => null);
    if (health8080?.ok) {
      const h = await health8080.json().catch(() => ({}));
      console.log(`note: :8080 healthz database=${h.database ?? "?"} (unchanged by this test)`);
    }

    console.log(`stage: start isolated API on :${TEST_PORT}`);
    const spawned = await spawnIsolatedVerifyApi(TEST_PORT);
    apiPid = spawned.pid;
    apiBase = spawned.baseUrl;
    console.log(`isolated_api: listening on :${TEST_PORT} pid=${apiPid}`);

    console.log("stage: ensure E2E owner + login");
    await ensureE2eOwnerOnPool(pool);
    const owner = await login(apiBase, OWNER_MOBILE, OWNER_PIN);
    check("owner_login", owner.status === 200 && !!owner.cookie, `status=${owner.status}`);
    if (!owner.cookie) throw new Error("Owner login failed");

    const ownerId = owner.body?.id;
    check("owner_id_present", typeof ownerId === "number", String(ownerId ?? ""));

    const unauth = await apiDelete(apiBase, "/users/999999", "");
    check("unauthorized_no_session", unauth.status === 401, `status=${unauth.status}`);

    const mgrCreate = await apiPostUser(apiBase, owner.cookie, {
      name: `E2E StaffDel Manager ${RUN}`,
      mobile: managerMobile,
      pin: "1234",
      role: "manager",
    });
    check("create_manager", mgrCreate.status === 201, `status=${mgrCreate.status}`);
    const managerId = mgrCreate.body?.id;
    if (managerId) fixtures.userIds.push(managerId);

    const workerCreate = await apiPostUser(apiBase, owner.cookie, {
      name: `E2E StaffDel Worker ${RUN}`,
      mobile: workerMobile,
      pin: "1234",
      role: "worker",
    });
    check("create_worker", workerCreate.status === 201, `status=${workerCreate.status}`);
    const workerId = workerCreate.body?.id;
    if (workerId) fixtures.userIds.push(workerId);

    if (!workerId) throw new Error("Worker fixture missing");

    const att = await pool.query(
      `INSERT INTO attendance (user_id, worker_name, date, clock_in)
       VALUES ($1, $2, CURRENT_DATE, '09:00:00')
       RETURNING id`,
      [workerId, `E2E StaffDel Worker ${RUN}`],
    );
    fixtures.attendanceIds.push(att.rows[0].id);

    const audit = await pool.query(
      `INSERT INTO audit_logs (user_id, user_name, action, entity, entity_id, details)
       VALUES ($1, $2, 'E2E_STAFF_DEL_TEST', 'user', $1, '{"fixture":true}'::jsonb)
       RETURNING id`,
      [workerId, `E2E StaffDel Worker ${RUN}`],
    );
    fixtures.auditIds.push(audit.rows[0].id);

    const sid = `e2e-staff-del-${workerId}-${RUN}`;
    await pool.query(
      `INSERT INTO session (sid, sess, expire) VALUES ($1, $2::json, NOW() + INTERVAL '1 day')`,
      [
        sid,
        JSON.stringify({
          user: { id: workerId, name: "Worker", mobile: workerMobile, role: "worker" },
        }),
      ],
    );
    check("session_seed", (await sessionCountForUser(pool, workerId)) >= 1);

    const salesBefore = (await pool.query("SELECT COUNT(*)::int AS c FROM sales")).rows[0].c;
    const billsBefore = (
      await pool.query("SELECT COUNT(*)::int AS c FROM historical_bills").catch(() => ({ rows: [{ c: -1 }] }))
    ).rows[0].c;

    const delWorker = await apiDelete(apiBase, `/users/${workerId}`, owner.cookie);
    check("owner_deletes_worker", delWorker.status === 200, `status=${delWorker.status}`);

    const userRow = await pool.query("SELECT 1 FROM users WHERE id = $1", [workerId]);
    check("worker_row_removed", userRow.rowCount === 0);
    const attRow = await pool.query("SELECT 1 FROM attendance WHERE user_id = $1", [workerId]);
    check("attendance_removed", attRow.rowCount === 0);
    check("sessions_invalidated", (await sessionCountForUser(pool, workerId)) === 0);

    const auditStill = await pool.query("SELECT id, user_id FROM audit_logs WHERE id = $1", [
      audit.rows[0].id,
    ]);
    check("audit_log_preserved", auditStill.rowCount === 1, `user_id=${auditStill.rows[0]?.user_id}`);

    const salesAfter = (await pool.query("SELECT COUNT(*)::int AS c FROM sales")).rows[0].c;
    check("sales_count_unchanged", salesBefore === salesAfter, `${salesBefore}->${salesAfter}`);
    if (billsBefore >= 0) {
      const billsAfter = (await pool.query("SELECT COUNT(*)::int AS c FROM historical_bills")).rows[0].c;
      check("historical_bills_unchanged", billsBefore === billsAfter, `${billsBefore}->${billsAfter}`);
    }

    const selfDel = await apiDelete(apiBase, `/users/${ownerId}`, owner.cookie);
    check("reject_self_delete", selfDel.status === 400, `status=${selfDel.status}`);

    const mgrLogin = await login(apiBase, managerMobile, "1234");
    check("manager_login", mgrLogin.status === 200, `status=${mgrLogin.status}`);

    const mgrDelOwner = await apiDelete(apiBase, `/users/${ownerId}`, mgrLogin.cookie);
    check("manager_cannot_delete_owner", mgrDelOwner.status === 400, `status=${mgrDelOwner.status}`);

    const mgrDelMgr = await apiDelete(apiBase, `/users/${managerId}`, mgrLogin.cookie);
    check("manager_cannot_delete_manager", mgrDelMgr.status === 400, `status=${mgrDelMgr.status}`);

    const worker2 = await apiPostUser(apiBase, owner.cookie, {
      name: `E2E StaffDel Worker2 ${RUN}`,
      mobile: worker2Mobile,
      pin: "1234",
      role: "worker",
    });
    const worker2Id = worker2.body?.id;
    if (worker2Id) fixtures.userIds.push(worker2Id);

    const mgrDelWorker2 = await apiDelete(apiBase, `/users/${worker2Id}`, mgrLogin.cookie);
    check("manager_deletes_worker", mgrDelWorker2.status === 200, `status=${mgrDelWorker2.status}`);

    const ownerDelOwner = await apiDelete(apiBase, `/users/${ownerId}`, owner.cookie);
    check("reject_delete_owner_account", ownerDelOwner.status === 400, `status=${ownerDelOwner.status}`);

    const worker3Mobile = `6${String(RUN).slice(-9)}`;
    const worker3Create = await apiPostUser(apiBase, owner.cookie, {
      name: `E2E StaffDel Worker3 ${RUN}`,
      mobile: worker3Mobile,
      pin: "1234",
      role: "worker",
    });
    const worker3Id = worker3Create.body?.id;
    if (worker3Id) fixtures.userIds.push(worker3Id);
    const worker3Login = await login(apiBase, worker3Mobile, "1234");
    const workerDelMgr = await apiDelete(apiBase, `/users/${managerId}`, worker3Login.cookie);
    check("worker_forbidden_delete_staff", workerDelMgr.status === 403, `status=${workerDelMgr.status}`);

    if (worker2Id) {
      const w2gone = await pool.query("SELECT 1 FROM users WHERE id = $1", [worker2Id]);
      check("worker2_removed_by_manager", w2gone.rowCount === 0);
    }

    fixtures.userIds = fixtures.userIds.filter((id) => id !== workerId && id !== worker2Id);
    fixtures.attendanceIds = [];
  } finally {
    console.log("stage: cleanup test fixtures + stop isolated API");
    await cleanupFixtures(pool).catch(() => undefined);
    await pool.end();
    stopIsolatedVerifyApi(apiPid);
  }

  if (failed) process.exit(1);
  console.log("\nAll staff delete integration checks passed (gemstone_bizref_verify)");
}

main().catch((e) => {
  console.error(e?.message ?? e);
  process.exit(1);
});
