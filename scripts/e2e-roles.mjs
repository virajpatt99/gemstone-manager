import {
  E2E_PREFIX,
  api,
  cleanupTracked,
  createTracker,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
  track,
} from "./e2e-helpers.mjs";

const tracker = createTracker();
let exitCode = 0;

try {
  const owner = await loginOwner();
  console.log("OWNER_LOGIN:", owner.status);

  const mgrMobile = e2eMobile("9");
  const wrkMobile = e2eMobile("8");
  const custMobile = e2eMobile("7");

  const mgr = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Manager"),
      mobile: mgrMobile,
      pin: "1234",
      role: "manager",
    }),
  });
  track(tracker, "users", mgr.body?.id);

  const wrk = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Worker"),
      mobile: wrkMobile,
      pin: "1234",
      role: "worker",
    }),
  });
  track(tracker, "users", wrk.body?.id);

  const custRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Customer User"),
      mobile: custMobile,
      city: "E2E",
    }),
  });
  track(tracker, "customers", custRec.body?.id);

  const custUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Customer User"),
      mobile: custMobile,
      pin: "1234",
      role: "customer",
      customerId: custRec.body?.id,
    }),
  });
  track(tracker, "users", custUser.body?.id);

  console.log(
    "CREATE_MGR:",
    mgr.status,
    "WRK:",
    wrk.status,
    "CUST_REC:",
    custRec.status,
    "CUST_USER:",
    custUser.status,
  );

  const mgrS = await login(mgrMobile, "1234");
  const wrkS = await login(wrkMobile, "1234");
  const custS = await login(custMobile, "1234");
  console.log("MGR_LOGIN:", mgrS.status, "WRK_LOGIN:", wrkS.status, "CUST_LOGIN:", custS.status);

  const mgrProducts = await api("/products", mgrS.cookie);
  const wrkSales = await api("/sales", wrkS.cookie);
  const custSales = await api("/sales", custS.cookie);
  const custMe = await api("/customers/me", custS.cookie);
  console.log("MGR_PRODUCTS:", mgrProducts.status);
  console.log("WRK_SALES:", wrkSales.status);
  console.log("CUST_SALES:", custSales.status, "count:", custSales.body?.length ?? 0);
  console.log("CUST_ME:", custMe.status, custMe.body?.mobile);

  const wrkUsers = await api("/users", wrkS.cookie);
  const mgrAudit = await api("/reports/audit-logs", mgrS.cookie);
  const custProducts = await api("/products", custS.cookie);
  const custAllCustomers = await api("/customers", custS.cookie);
  const wrkBills = await api("/bills", wrkS.cookie);
  const mgrBills = await api("/bills", mgrS.cookie);
  const ownerAudit = await api("/reports/audit-logs", owner.cookie);

  console.log("WRK_USERS_FORBIDDEN:", wrkUsers.status, wrkUsers.body?.error);
  console.log("MGR_AUDIT_FORBIDDEN:", mgrAudit.status, mgrAudit.body?.error);
  console.log("CUST_PRODUCTS_FORBIDDEN:", custProducts.status, custProducts.body?.error);
  console.log("CUST_ALL_CUSTOMERS_FORBIDDEN:", custAllCustomers.status, custAllCustomers.body?.error);
  console.log("WRK_BILLS_FORBIDDEN:", wrkBills.status, wrkBills.body?.error);
  console.log("MGR_BILLS_ALLOWED:", mgrBills.status);
  console.log("OWNER_AUDIT_ALLOWED:", ownerAudit.status);

  const pass =
    owner.status === 200 &&
    mgr.status === 201 &&
    wrk.status === 201 &&
    custUser.status === 201 &&
    mgrS.status === 200 &&
    wrkS.status === 200 &&
    custS.status === 200 &&
    mgrProducts.status === 200 &&
    wrkSales.status === 200 &&
    custMe.status === 200 &&
    wrkUsers.status === 403 &&
    mgrAudit.status === 403 &&
    custProducts.status === 403 &&
    custAllCustomers.status === 403 &&
    wrkBills.status === 403 &&
    mgrBills.status === 200 &&
    ownerAudit.status === 200;

  console.log("E2E_ROLES:", pass ? "PASS" : "FAIL");
  if (!pass) exitCode = 1;
} catch (err) {
  console.error("E2E_ROLES_ERROR:", err.message);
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
