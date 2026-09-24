/**
 * Task 5F-8: Login and PIN rate-limit hardening tests.
 * Run: node scripts/test-login-rate-limit.mjs
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  api,
  cleanupTracked,
  createTracker,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
  track,
} from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const rateLimitPath = path.join(root, "artifacts", "api-server", "src", "lib", "loginRateLimit.ts");
const rateLimitImport = JSON.stringify(pathToFileURL(rateLimitPath).href);
const BASE = "http://127.0.0.1:8080/api";

let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

function runNode(script) {
  return spawnSync(process.execPath, ["--experimental-strip-types", "-e", script], {
    encoding: "utf8",
  });
}

async function postLogin(mobile, pin, headers = {}) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ mobile, pin }),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

{
  const unitTests = `
    import {
      checkLoginAllowed,
      recordLoginFailure,
      clearLoginAttempts,
      checkLoginIpAllowed,
      recordLoginIpFailure,
      checkPinChangeAllowed,
      recordPinChangeFailure,
      clearPinChangeAttempts,
      checkOwnerPinResetAllowed,
      recordOwnerPinResetAttempt,
      __resetAllRateLimitsForTests,
    } from ${rateLimitImport};

    __resetAllRateLimitsForTests();

    for (let i = 0; i < 10; i++) recordLoginFailure("9000000001");
    const mobileBlocked = checkLoginAllowed("9000000001");
    if (mobileBlocked.allowed || !mobileBlocked.retryAfterSec) {
      console.error("MOBILE_LIMIT_FAIL");
      process.exit(1);
    }

    clearLoginAttempts("9000000001");
    if (!checkLoginAllowed("9000000001").allowed) {
      console.error("MOBILE_CLEAR_FAIL");
      process.exit(1);
    }

    __resetAllRateLimitsForTests();
    for (let i = 0; i < 30; i++) recordLoginIpFailure("198.51.100.10");
    if (checkLoginIpAllowed("198.51.100.10").allowed) {
      console.error("IP_LIMIT_FAIL");
      process.exit(1);
    }
    if (!checkLoginIpAllowed("198.51.100.11").allowed) {
      console.error("IP_ISOLATION_FAIL");
      process.exit(1);
    }

    __resetAllRateLimitsForTests();
    for (let i = 0; i < 5; i++) recordPinChangeFailure(42);
    if (checkPinChangeAllowed(42).allowed) {
      console.error("PIN_CHANGE_LIMIT_FAIL");
      process.exit(1);
    }
    clearPinChangeAttempts(42);
    if (!checkPinChangeAllowed(42).allowed) {
      console.error("PIN_CHANGE_CLEAR_FAIL");
      process.exit(1);
    }

    __resetAllRateLimitsForTests();
    for (let i = 0; i < 15; i++) recordOwnerPinResetAttempt(7);
    if (checkOwnerPinResetAllowed(7).allowed) {
      console.error("OWNER_RESET_LIMIT_FAIL");
      process.exit(1);
    }

    console.log("UNIT_OK");
  `;

  const r = runNode(unitTests);
  const out = `${r.stdout}${r.stderr}`;
  check("unit_rate_limiters", r.status === 0 && out.includes("UNIT_OK"), out.trim());
}

try {
  const owner = await loginOwner();
  check("owner_login", owner.status === 200);

  const tracker = createTracker();

  // A/B — mobile login limiter via API (unique mobile + IP)
  const mobileLimitMobile = e2eMobile("8");
  const mobileLimitIp = "203.0.113.10";
  let eleventhStatus = 0;
  for (let i = 0; i < 11; i++) {
    const res = await postLogin(mobileLimitMobile, "0000", { "X-Forwarded-For": mobileLimitIp });
    if (i < 10) {
      check(`mobile_fail_${i + 1}_401`, res.status === 401);
    } else {
      eleventhStatus = res.status;
    }
  }
  check("B_mobile_11th_rejected_429", eleventhStatus === 429, `status=${eleventhStatus}`);

  // C — successful login clears mobile counter
  const clearMobile = e2eMobile("7");
  const clearIp = "203.0.113.20";
  for (let i = 0; i < 9; i++) {
    await postLogin(clearMobile, "0000", { "X-Forwarded-For": clearIp });
  }
  const wrkCreate = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("RateLimit Worker"),
      mobile: clearMobile,
      pin: "1234",
      role: "worker",
    }),
  });
  check("C_create_user_for_login", wrkCreate.status === 201);
  if (wrkCreate.body?.id) track(tracker, "users", wrkCreate.body.id);

  const successLogin = await postLogin(clearMobile, "1234", { "X-Forwarded-For": clearIp });
  check("C_success_login_200", successLogin.status === 200);

  const afterClearStatuses = [];
  for (let i = 0; i < 11; i++) {
    const res = await postLogin(clearMobile, "0000", { "X-Forwarded-For": clearIp });
    afterClearStatuses.push(res.status);
  }
  check(
    "C_mobile_counter_cleared_10x401",
    afterClearStatuses.slice(0, 10).every((s) => s === 401),
    afterClearStatuses.slice(0, 10).join(","),
  );
  check("C_mobile_counter_cleared_11th_429", afterClearStatuses[10] === 429);

  // D/E — IP limit with distinct mobiles, same IP
  const ipLimitAddr = "203.0.113.30";
  let ipBlockedStatus = 0;
  for (let i = 0; i < 31; i++) {
    const mobile = e2eMobile("6");
    const res = await postLogin(mobile, "0000", { "X-Forwarded-For": ipLimitAddr });
    if (i === 30) ipBlockedStatus = res.status;
  }
  check("D_ip_limit_31st_rejected_429", ipBlockedStatus === 429, `status=${ipBlockedStatus}`);

  const otherIpStatus = (await postLogin(e2eMobile("5"), "0000", { "X-Forwarded-For": "203.0.113.31" })).status;
  check("E_different_ip_not_blocked", otherIpStatus === 401, `status=${otherIpStatus}`);

  // F — PIN change rate limit
  const pinUserMobile = e2eMobile("4");
  const pinUserCreate = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("PinChange RL"),
      mobile: pinUserMobile,
      pin: "1234",
      role: "worker",
    }),
  });
  check("F_create_pin_user", pinUserCreate.status === 201);
  if (pinUserCreate.body?.id) track(tracker, "users", pinUserCreate.body.id);
  const pinSession = await login(pinUserMobile, "1234");
  check("F_pin_user_login", pinSession.status === 200);

  let pinChangeBlocked = null;
  for (let i = 0; i < 6; i++) {
    const res = await api("/auth/me", pinSession.cookie, {
      method: "PATCH",
      body: JSON.stringify({ currentPin: "9999", newPin: "5678" }),
    });
    if (i < 5) check(`F_pin_fail_${i + 1}_401`, res.status === 401);
    else pinChangeBlocked = res;
  }
  check(
    "F_pin_change_6th_429",
    pinChangeBlocked?.status === 429,
    `status=${pinChangeBlocked?.status}`,
  );
  check(
    "F_pin_change_429_has_retry",
    typeof pinChangeBlocked?.body?.retryAfterSec === "number",
  );

  // G — owner PIN reset rate limit (unique target each attempt except last block check)
  const resetIp = "203.0.113.40";
  const resetTargets = [];
  for (let i = 0; i < 16; i++) {
    const mobile = e2eMobile("3");
    const created = await api("/users", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName(`ResetTarget ${i}`),
        mobile,
        pin: "1234",
        role: "worker",
      }),
      headers: { "X-Forwarded-For": resetIp },
    });
    if (created.body?.id) {
      resetTargets.push(created.body.id);
      track(tracker, "users", created.body.id);
    }
    const patch = await api(`/users/${created.body?.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ pin: "4321" }),
      headers: { "X-Forwarded-For": resetIp },
    });
    if (i < 15) check(`G_reset_${i + 1}_200`, patch.status === 200, `status=${patch.status}`);
    else check("G_owner_reset_16th_429", patch.status === 429, `status=${patch.status}`);
  }

  // H — successful legitimate operations still work (fresh owner session path)
  const legitMobile = e2eMobile("2");
  const legitCreate = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Legit Ops"),
      mobile: legitMobile,
      pin: "1234",
      role: "worker",
    }),
  });
  check("H_create_legit_user", legitCreate.status === 201);
  if (legitCreate.body?.id) track(tracker, "users", legitCreate.body.id);

  const legitSession = await login(legitMobile, "1234");
  check("H_legit_login", legitSession.status === 200);

  const legitPinChange = await api("/auth/me", legitSession.cookie, {
    method: "PATCH",
    body: JSON.stringify({ currentPin: "1234", newPin: "8765" }),
  });
  check("H_legit_pin_change", legitPinChange.status === 200, `status=${legitPinChange.status}`);

  await cleanupTracked(tracker, owner.cookie);
} catch (err) {
  check("integration_tests", false, err.message);
}

if (failed) {
  console.error(`\nFAILED: ${failed} check(s) failed`);
  process.exitCode = 1;
} else {
  console.log("\nALL_LOGIN_RATE_LIMIT_CHECKS_PASS");
}
