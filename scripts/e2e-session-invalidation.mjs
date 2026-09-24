/**
 * E2E: immediate session invalidation and live authorization (Task 5B).
 * Run: node scripts/e2e-session-invalidation.mjs
 */
import {
  api,
  cleanupTracked,
  createTracker,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
  makeExpect,
  track,
  withDbClient,
} from "./e2e-helpers.mjs";

const tracker = createTracker();
const checks = [];
const expect = makeExpect(checks);
let exitCode = 0;

async function countUserSessions(userId) {
  return withDbClient(async (client) => {
    const result = await client.query(
      `SELECT COUNT(*)::int AS count FROM session WHERE (sess->'user'->>'id') = $1`,
      [String(userId)],
    );
    return result.rows[0]?.count ?? 0;
  });
}

try {
  const owner = await loginOwner();
  expect("owner_login", owner.status === 200);

  const mgrMobile = e2eMobile("9");
  const wrkMobile = e2eMobile("8");
  const pinTargetMobile = e2eMobile("7");
  const selfPinMobile = e2eMobile("6");

  const mgrCreate = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Mgr Session"),
      mobile: mgrMobile,
      pin: "1234",
      role: "manager",
    }),
  });
  track(tracker, "users", mgrCreate.body?.id);
  expect("create_manager", mgrCreate.status === 201, `status=${mgrCreate.status}`);

  const wrkCreate = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Wrk Session"),
      mobile: wrkMobile,
      pin: "1234",
      role: "worker",
    }),
  });
  track(tracker, "users", wrkCreate.body?.id);
  expect("create_worker", wrkCreate.status === 201, `status=${wrkCreate.status}`);

  const pinTargetCreate = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Pin Target"),
      mobile: pinTargetMobile,
      pin: "1234",
      role: "worker",
    }),
  });
  track(tracker, "users", pinTargetCreate.body?.id);
  expect("create_pin_target", pinTargetCreate.status === 201);

  const selfPinCreate = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Self Pin"),
      mobile: selfPinMobile,
      pin: "1234",
      role: "worker",
    }),
  });
  track(tracker, "users", selfPinCreate.body?.id);
  expect("create_self_pin_user", selfPinCreate.status === 201);

  const mgrSession = await login(mgrMobile, "1234");
  const wrkSession = await login(wrkMobile, "1234");
  const pinTargetSession = await login(pinTargetMobile, "1234");
  const selfPinSessionA = await login(selfPinMobile, "1234");
  const selfPinSessionB = await login(selfPinMobile, "1234");
  expect("login_test_users", [mgrSession, wrkSession, pinTargetSession, selfPinSessionA, selfPinSessionB].every((s) => s.status === 200));

  // G. Unchanged active user continues working
  const mgrBefore = await api("/products", mgrSession.cookie);
  expect("G_active_user_before", mgrBefore.status === 200, `status=${mgrBefore.status}`);

  // A. Inactive user session rejected
  const inactivePatch = await api(`/users/${wrkCreate.body.id}`, owner.cookie, {
    method: "PATCH",
    body: JSON.stringify({ status: "inactive" }),
  });
  expect("A_set_inactive", inactivePatch.status === 200, `status=${inactivePatch.status}`);

  const wrkAfterInactive = await api("/sales", wrkSession.cookie);
  expect("A_inactive_session_rejected", wrkAfterInactive.status === 401, `status=${wrkAfterInactive.status}`);

  const wrkSessionsAfter = await countUserSessions(wrkCreate.body.id);
  expect("A_session_destroyed", wrkSessionsAfter === 0, `count=${wrkSessionsAfter}`);

  // C. Manager demoted to worker loses manager-only access
  const mgrBillsBefore = await api("/bills", mgrSession.cookie);
  expect("C_manager_bills_before_demote", mgrBillsBefore.status === 200, `status=${mgrBillsBefore.status}`);

  const demotePatch = await api(`/users/${mgrCreate.body.id}`, owner.cookie, {
    method: "PATCH",
    body: JSON.stringify({ role: "worker" }),
  });
  expect("C_demote_manager", demotePatch.status === 200, `status=${demotePatch.status}`);

  const mgrBillsAfterDemote = await api("/bills", mgrSession.cookie);
  expect("C_demoted_manager_forbidden", mgrBillsAfterDemote.status === 403, `status=${mgrBillsAfterDemote.status}`);

  const mgrStaffAfterDemote = await api("/products", mgrSession.cookie);
  expect("C_demoted_still_staff", mgrStaffAfterDemote.status === 200, `status=${mgrStaffAfterDemote.status}`);

  // D. Worker promoted to manager without fresh login
  const promotePatch = await api(`/users/${mgrCreate.body.id}`, owner.cookie, {
    method: "PATCH",
    body: JSON.stringify({ role: "manager" }),
  });
  expect("D_promote_worker", promotePatch.status === 200, `status=${promotePatch.status}`);

  const mgrBillsAfterPromote = await api("/bills", mgrSession.cookie);
  expect("D_promoted_manager_access", mgrBillsAfterPromote.status === 200, `status=${mgrBillsAfterPromote.status}`);

  const mgrMeAfterPromote = await api("/auth/me", mgrSession.cookie);
  expect("D_promoted_role_in_me", mgrMeAfterPromote.status === 200 && mgrMeAfterPromote.body?.role === "manager", JSON.stringify(mgrMeAfterPromote.body));

  // E. Owner PIN reset invalidates target sessions
  const pinResetPatch = await api(`/users/${pinTargetCreate.body.id}`, owner.cookie, {
    method: "PATCH",
    body: JSON.stringify({ pin: "5678" }),
  });
  expect("E_owner_pin_reset", pinResetPatch.status === 200, `status=${pinResetPatch.status}`);

  const pinTargetOldSession = await api("/sales", pinTargetSession.cookie);
  expect("E_old_session_rejected", pinTargetOldSession.status === 401, `status=${pinTargetOldSession.status}`);

  const pinTargetNewLogin = await login(pinTargetMobile, "5678");
  expect("E_new_pin_login", pinTargetNewLogin.status === 200, `status=${pinTargetNewLogin.status}`);

  // F. Self PIN change keeps current session, invalidates others
  const sessionsBeforeSelfPin = await countUserSessions(selfPinCreate.body.id);
  expect("F_two_sessions_before", sessionsBeforeSelfPin >= 2, `count=${sessionsBeforeSelfPin}`);

  const selfPinPatch = await api("/auth/me", selfPinSessionA.cookie, {
    method: "PATCH",
    body: JSON.stringify({ currentPin: "1234", newPin: "4321" }),
  });
  expect("F_self_pin_change", selfPinPatch.status === 200, `status=${selfPinPatch.status}`);

  const selfPinCurrent = await api("/sales", selfPinSessionA.cookie);
  expect("F_current_session_works", selfPinCurrent.status === 200, `status=${selfPinCurrent.status}`);

  const selfPinOther = await api("/sales", selfPinSessionB.cookie);
  expect("F_other_session_rejected", selfPinOther.status === 401, `status=${selfPinOther.status}`);

  const sessionsAfterSelfPin = await countUserSessions(selfPinCreate.body.id);
  expect("F_one_session_remaining", sessionsAfterSelfPin === 1, `count=${sessionsAfterSelfPin}`);

  // B. Deleted user session rejected
  const deleteUser = await api(`/users/${pinTargetCreate.body.id}`, owner.cookie, {
    method: "DELETE",
  });
  expect("B_delete_user", deleteUser.status === 200, `status=${deleteUser.status}`);
  tracker.users = tracker.users.filter((id) => id !== pinTargetCreate.body.id);

  const deletedUserSession = await api("/sales", pinTargetNewLogin.cookie);
  expect("B_deleted_user_rejected", deletedUserSession.status === 401, `status=${deletedUserSession.status}`);

  // G. Unchanged active user still works after unrelated changes
  const mgrAfterAll = await api("/products", mgrSession.cookie);
  expect("G_active_user_after", mgrAfterAll.status === 200, `status=${mgrAfterAll.status}`);

  const failed = checks.filter((c) => !c.ok);
  if (failed.length > 0) {
    console.error("FAILED_CHECKS:", failed.map((f) => `${f.name}${f.detail ? ` (${f.detail})` : ""}`).join("; "));
    exitCode = 1;
  } else {
    console.log("ALL_CHECKS_PASS:", checks.length);
  }
} catch (err) {
  console.error("E2E_SESSION_INVALIDATION_FATAL:", err);
  exitCode = 1;
} finally {
  const owner = await loginOwner().catch(() => null);
  if (owner?.cookie) {
    await cleanupTracked(tracker, owner.cookie);
  }
  process.exit(exitCode);
}
