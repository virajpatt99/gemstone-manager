import fs from "fs";
import path from "path";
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

const BASE = "http://127.0.0.1:8080/api";
const ts = Date.now();
const UPLOAD_ROOT = path.join(process.cwd(), "artifacts", "api-server", "uploads");

const TEST_FILES = {
  "staff-docs": `${E2E_PREFIX}-staff-${ts}.txt`,
  purchases: `${E2E_PREFIX}-purchase-${ts}.txt`,
  bills: `${E2E_PREFIX}-bill-${ts}.txt`,
  products: `${E2E_PREFIX}-product-${ts}.txt`,
  avatars: `${E2E_PREFIX}-avatar-${ts}.txt`,
};

const tracker = createTracker();
const checks = [];
const expect = makeExpect(checks);
let exitCode = 0;

async function getUpload(pathSuffix, cookie) {
  const headers = cookie ? { Cookie: cookie } : {};
  const url = pathSuffix.startsWith("storage/")
    ? `${BASE}/${pathSuffix}`
    : `${BASE}/uploads/${pathSuffix}`;
  const res = await fetch(url, { headers });
  return { status: res.status, body: await res.text().catch(() => "") };
}

function writeTestFiles() {
  for (const [category, filename] of Object.entries(TEST_FILES)) {
    const dir = path.join(UPLOAD_ROOT, category);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, filename), `E2E content ${category}`);
  }
}

function cleanupTestFiles() {
  for (const [category, filename] of Object.entries(TEST_FILES)) {
    try {
      fs.unlinkSync(path.join(UPLOAD_ROOT, category, filename));
    } catch {
      /* ignore */
    }
  }
}

try {
  writeTestFiles();

  const owner = await loginOwner();
  const mgrMobile = e2eMobile("9");
  const wrkMobile = e2eMobile("8");
  const custMobile = e2eMobile("7");

  const mgr = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Mgr"),
      mobile: mgrMobile,
      pin: "1234",
      role: "manager",
    }),
  });
  track(tracker, "users", mgr.body?.id);

  const wrk = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Wrk"),
      mobile: wrkMobile,
      pin: "1234",
      role: "worker",
    }),
  });
  track(tracker, "users", wrk.body?.id);

  const custRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Cust"), mobile: custMobile }),
  });
  track(tracker, "customers", custRec.body?.id);

  const custUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Cust"),
      mobile: custMobile,
      pin: "1234",
      role: "customer",
      customerId: custRec.body?.id,
    }),
  });
  track(tracker, "users", custUser.body?.id);

  const mgrSession = await login(mgrMobile, "1234");
  const wrkSession = await login(wrkMobile, "1234");
  const custSession = await login(custMobile, "1234");

  for (const [category, filename] of Object.entries(TEST_FILES)) {
    const r = await getUpload(`${category}/${filename}`);
    expect(`UNAUTH_${category}`, r.status === 401, `got ${r.status}`);
  }

  expect(
    "STAFF_OWNER",
    (await getUpload(`staff-docs/${TEST_FILES["staff-docs"]}`, owner.cookie)).status === 200,
  );
  expect(
    "STAFF_MGR_FORBIDDEN",
    (await getUpload(`staff-docs/${TEST_FILES["staff-docs"]}`, mgrSession.cookie)).status === 403,
  );
  expect(
    "STAFF_WRK_FORBIDDEN",
    (await getUpload(`staff-docs/${TEST_FILES["staff-docs"]}`, wrkSession.cookie)).status === 403,
  );
  expect(
    "STAFF_CUST_FORBIDDEN",
    (await getUpload(`staff-docs/${TEST_FILES["staff-docs"]}`, custSession.cookie)).status === 403,
  );

  expect(
    "PURCHASE_WRK",
    (await getUpload(`purchases/${TEST_FILES.purchases}`, wrkSession.cookie)).status === 200,
  );
  expect(
    "PURCHASE_CUST_FORBIDDEN",
    (await getUpload(`purchases/${TEST_FILES.purchases}`, custSession.cookie)).status === 403,
  );

  expect(
    "BILL_MGR",
    (await getUpload(`bills/${TEST_FILES.bills}`, mgrSession.cookie)).status === 200,
  );
  expect(
    "BILL_WRK_FORBIDDEN",
    (await getUpload(`bills/${TEST_FILES.bills}`, wrkSession.cookie)).status === 403,
  );

  expect(
    "PRODUCT_WRK",
    (await getUpload(`products/${TEST_FILES.products}`, wrkSession.cookie)).status === 200,
  );
  expect(
    "PRODUCT_CUST_FORBIDDEN",
    (await getUpload(`products/${TEST_FILES.products}`, custSession.cookie)).status === 403,
  );

  expect(
    "AVATAR_CUST",
    (await getUpload(`avatars/${TEST_FILES.avatars}`, custSession.cookie)).status === 200,
  );

  expect(
    "TRAVERSAL_UNAUTH",
    (await getUpload(`staff-docs/../products/${TEST_FILES.products}`)).status === 401,
  );
  expect(
    "TRAVERSAL_WRK_STAFF",
    (await getUpload(`products/../staff-docs/${TEST_FILES["staff-docs"]}`, wrkSession.cookie)).status === 403,
  );
  expect(
    "TRAVERSAL_EXTRA_SEGMENT",
    (await getUpload(`staff-docs/${TEST_FILES["staff-docs"]}/extra`, owner.cookie)).status === 404,
  );

  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  const form = new FormData();
  form.append("file", new Blob([png], { type: "image/png" }), `${E2E_PREFIX}-upload.png`);
  const uploadRes = await fetch(`${BASE}/upload/image`, {
    method: "POST",
    headers: { Cookie: wrkSession.cookie },
    body: form,
  });
  const uploadBody = uploadRes.ok ? await uploadRes.json() : null;
  const storageUrl = uploadBody?.url?.startsWith("/api/storage/products/");
  const legacyUrl = uploadBody?.url?.includes("/api/uploads/products/");
  expect("UPLOAD_ENDPOINT", uploadRes.status === 200 && (storageUrl || legacyUrl));
  if (uploadBody?.url) {
    const readPath = uploadBody.url.replace(/^\/api\//, "");
    expect("UPLOADED_PRODUCT_READ", (await getUpload(readPath, wrkSession.cookie)).status === 200);
    if (legacyUrl) {
      try {
        const fname = readPath.split("/").pop();
        fs.unlinkSync(path.join(UPLOAD_ROOT, "products", fname));
      } catch {
        /* ignore */
      }
    }
  }

  const pass = checks.every((c) => c.ok);
  console.log("E2E_UPLOAD_SECURITY:", pass ? "PASS" : "FAIL");
  if (!pass) exitCode = 1;
} catch (err) {
  console.error("E2E_UPLOAD_SECURITY_ERROR:", err.message);
  exitCode = 1;
} finally {
  cleanupTestFiles();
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
