import {
  E2E_PREFIX,
  api,
  cleanupTracked,
  createTracker,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
  makeExpect,
  track,
} from "./e2e-helpers.mjs";

const tracker = createTracker();
const checks = [];
const expect = makeExpect(checks);
let exitCode = 0;

try {
  const owner = await loginOwner();

  const custMobileA = e2eMobile("7");
  const custMobileB = e2eMobile("6");

  const recA = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Iso A"), mobile: custMobileA }),
  });
  track(tracker, "customers", recA.body?.id);
  expect("CREATE_CUST_A", recA.status === 201, String(recA.body?.id));

  const recB = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Iso B"), mobile: custMobileB }),
  });
  track(tracker, "customers", recB.body?.id);
  expect("CREATE_CUST_B", recB.status === 201, String(recB.body?.id));

  const acctA = await api(`/customers/${recA.body.id}/create-account`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ pin: "1234" }),
  });
  track(tracker, "users", acctA.body?.userId ?? acctA.body?.user_id);
  expect("CREATE_ACCT_A", acctA.status === 201);

  const acctB = await api(`/customers/${recB.body.id}/create-account`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ pin: "1234" }),
  });
  track(tracker, "users", acctB.body?.userId ?? acctB.body?.user_id);
  expect("CREATE_ACCT_B", acctB.status === 201);

  const userA = await login(custMobileA, "1234");
  const userB = await login(custMobileB, "1234");
  expect("LOGIN_A", userA.status === 200);
  expect("LOGIN_B", userB.status === 200);

  const meA = await api("/customers/me", userA.cookie);
  const meB = await api("/customers/me", userB.cookie);
  expect("ME_A", meA.status === 200 && meA.body?.id === recA.body.id);
  expect("ME_B", meB.status === 200 && meB.body?.id === recB.body.id);

  const salesA = await api(`/customers/${recA.body.id}/sales`, userA.cookie);
  const salesB = await api(`/customers/${recB.body.id}/sales`, userB.cookie);
  expect("OWN_SALES_A", salesA.status === 200);
  expect("OWN_SALES_B", salesB.status === 200);

  const crossA = await api(`/customers/${recB.body.id}`, userA.cookie);
  const crossB = await api(`/customers/${recA.body.id}`, userB.cookie);
  expect("CROSS_CUST_FORBIDDEN_A", crossA.status === 403);
  expect("CROSS_CUST_FORBIDDEN_B", crossB.status === 403);

  // FK mobile-change tests on disposable fixtures only
  const fkMobile = e2eMobile("5");
  const fkRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("FK Mobile Test"), mobile: fkMobile }),
  });
  track(tracker, "customers", fkRec.body?.id);
  expect("CREATE_FK_CUST", fkRec.status === 201);

  const fkAcct = await api(`/customers/${fkRec.body.id}/create-account`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ pin: "1234" }),
  });
  const fkUserId = fkAcct.body?.userId ?? fkAcct.body?.user_id;
  track(tracker, "users", fkUserId);
  expect("CREATE_FK_ACCT", fkAcct.status === 201);

  const fkUserLogin = await login(fkMobile, "1234");
  expect("FK_USER_LOGIN", fkUserLogin.status === 200);

  const newCustMobile = e2eMobile("4");
  await api(`/customers/${fkRec.body.id}`, owner.cookie, {
    method: "PATCH",
    body: JSON.stringify({ mobile: newCustMobile }),
  });

  const afterCustMobileChange = await login(fkMobile, "1234");
  const meAfterCustMobile = await api("/customers/me", afterCustMobileChange.cookie);
  expect(
    "ACCESS_AFTER_CUSTOMER_MOBILE_CHANGE",
    meAfterCustMobile.status === 200 && meAfterCustMobile.body?.id === fkRec.body.id,
  );

  const newUserMobile = e2eMobile("3");
  await api(`/users/${fkUserId}`, owner.cookie, {
    method: "PATCH",
    body: JSON.stringify({ mobile: newUserMobile }),
  });

  const afterUserMobileChange = await login(newUserMobile, "1234");
  const meAfterUserMobile = await api("/customers/me", afterUserMobileChange.cookie);
  expect(
    "ACCESS_AFTER_USER_MOBILE_CHANGE",
    meAfterUserMobile.status === 200 && meAfterUserMobile.body?.id === fkRec.body.id,
  );

  const orphanMobile = e2eMobile("2");
  const orphanFail = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Orphan Blocked"),
      mobile: orphanMobile,
      pin: "1234",
      role: "customer",
    }),
  });
  expect("ORPHAN_CREATE_BLOCKED", orphanFail.status === 400);

  // FK must beat id-fallback: dedicated linked pair + separate customer
  const linkedMobile = e2eMobile("1");
  const otherMobile = e2eMobile("6");
  const linkedRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("FK Primary"), mobile: linkedMobile }),
  });
  track(tracker, "customers", linkedRec.body?.id);
  const otherRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("FK Other"), mobile: otherMobile }),
  });
  track(tracker, "customers", otherRec.body?.id);

  const linkedAcct = await api(`/customers/${linkedRec.body.id}/create-account`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ pin: "1234" }),
  });
  track(tracker, "users", linkedAcct.body?.userId ?? linkedAcct.body?.user_id);

  const linkedLogin = await login(linkedMobile, "1234");
  if (linkedLogin.status === 200) {
    const linkedMe = await api("/customers/me", linkedLogin.cookie);
    expect(
      "FK_OVERRIDES_ID_FALLBACK",
      linkedMe.status === 200 && linkedMe.body?.id === linkedRec.body.id,
      `got ${linkedMe.body?.id}`,
    );
    const wrongCust = await api(`/customers/${otherRec.body.id}`, linkedLogin.cookie);
    expect("FK_NO_CROSS_CUSTOMER", wrongCust.status === 403);
  } else {
    expect("FK_OVERRIDES_ID_FALLBACK", false, "linked user login failed");
  }

  const pass = checks.every((c) => c.ok);
  console.log("E2E_CUSTOMER_ISOLATION:", pass ? "PASS" : "FAIL");
  if (!pass) exitCode = 1;
} catch (err) {
  console.error("E2E_CUSTOMER_ISOLATION_ERROR:", err.message);
  exitCode = 1;
} finally {
  try {
    const owner = await loginOwner();
    const warnings = await cleanupTracked(tracker, owner.cookie);
    console.log(`E2E_CLEANUP (${E2E_PREFIX}):`, warnings.length ? "warnings" : "ok");
  } catch (cleanupErr) {
    console.error("E2E_CLEANUP_FAILED:", cleanupErr.message);
    if (exitCode === 0) exitCode = 1;
  }
}

process.exit(exitCode);
