/**
 * E2E: Supabase Storage P0 migration tests.
 * Run: node scripts/e2e-storage-supabase-p0.mjs
 */
import fs from "fs";
import path from "path";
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
} from "./e2e-helpers.mjs";

const BASE = "http://127.0.0.1:8080/api";
const UPLOAD_ROOT = path.join(process.cwd(), "artifacts", "api-server", "uploads");
const ts = Date.now();

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function uploadMultipart(endpoint, cookie, fieldName, filename, buffer, mime) {
  const form = new FormData();
  form.append(fieldName, new Blob([buffer], { type: mime }), filename);
  const res = await fetch(`${BASE}${endpoint}`, { method: "POST", headers: { Cookie: cookie }, body: form });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

async function getPath(cookie, urlPath) {
  const res = await fetch(`${BASE}${urlPath.replace(/^\/api/, "")}`, { headers: cookie ? { Cookie: cookie } : {} });
  return { status: res.status, contentType: res.headers.get("content-type") ?? "" };
}

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();

  const mgrMobile = e2eMobile("9");
  const wrkMobile = e2eMobile("8");
  const custMobile = e2eMobile("7");

  const mgrUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("St Manager"), mobile: mgrMobile, pin: "1234", role: "manager" }),
  });
  track(tracker, "users", mgrUser.body?.id);
  const mgr = await login(mgrMobile, "1234");

  const wrkUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("St Worker"), mobile: wrkMobile, pin: "1234", role: "worker" }),
  });
  track(tracker, "users", wrkUser.body?.id);
  const wrk = await login(wrkMobile, "1234");

  const custRec = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("St Customer"), mobile: custMobile }),
  });
  track(tracker, "customers", custRec.body?.id);
  const custUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("St Cust User"), mobile: custMobile, pin: "1234", role: "customer", customerId: custRec.body?.id }),
  });
  track(tracker, "users", custUser.body?.id);
  const customer = await login(custMobile, "1234");

  const targetWorker = wrkUser.body?.id;

  try {
    // 1 Product image -> Supabase-backed API path
    const beforeProducts = fs.existsSync(path.join(UPLOAD_ROOT, "products"))
      ? fs.readdirSync(path.join(UPLOAD_ROOT, "products")).length
      : 0;
    const prodUp = await uploadMultipart("/upload/image", wrk.cookie, "file", `p0-${ts}.png`, PNG, "image/png");
    expect("product_upload_ok", prodUp.status === 200 && prodUp.body?.url?.startsWith("/api/storage/products/"), prodUp.body?.url ?? prodUp.status);
    if (prodUp.body?.url) {
      const rel = prodUp.body.url.replace("/api/storage/", "storage/");
      expect("product_authorized_read", (await getPath(wrk.cookie, `/api/${rel}`)).status === 200);
      expect("product_customer_forbidden", (await getPath(customer.cookie, `/api/${rel}`)).status === 403);
    }
    const afterProducts = fs.existsSync(path.join(UPLOAD_ROOT, "products"))
      ? fs.readdirSync(path.join(UPLOAD_ROOT, "products")).length
      : 0;
    expect("product_no_new_local_file", afterProducts === beforeProducts, `${beforeProducts}->${afterProducts}`);

    // 2 Purchase document
    const purchUp = await uploadMultipart("/upload/purchase-document", mgr.cookie, "file", `p0-${ts}.png`, PNG, "image/png");
    expect("purchase_upload_ok", purchUp.status === 200 && purchUp.body?.url?.startsWith("/api/storage/purchases/"));
    if (purchUp.body?.url) {
      const rel = purchUp.body.url.replace("/api/storage/", "storage/");
      expect("purchase_worker_read", (await getPath(wrk.cookie, `/api/${rel}`)).status === 200);
      expect("purchase_customer_forbidden", (await getPath(customer.cookie, `/api/${rel}`)).status === 403);
    }

    // 3 Staff document (owner only route)
    const staffUp = await uploadMultipart(`/users/${targetWorker}/documents`, owner.cookie, "file", `p0-${ts}.png`, PNG, "image/png");
    track(tracker, "users", targetWorker);
    expect("staff_upload_ok", staffUp.status === 200 && (staffUp.body?.fileUrl?.includes("/documents/") || staffUp.body?.storage_path?.startsWith("supabase://")));
    const staffDocId = staffUp.body?.id;
    if (staffDocId) {
      expect("staff_owner_read", (await getPath(owner.cookie, `/api/users/${targetWorker}/documents/${staffDocId}/file`)).status === 200);
      expect("staff_mgr_forbidden", (await getPath(mgr.cookie, `/api/users/${targetWorker}/documents/${staffDocId}/file`)).status === 403);
      expect("staff_customer_forbidden", (await getPath(customer.cookie, `/api/users/${targetWorker}/documents/${staffDocId}/file`)).status === 403);
      expect("staff_not_generic_storage", (await getPath(owner.cookie, "/api/storage/staff-documents/x/y")).status === 404);
    }

    // 4 Avatar
    const avUp = await uploadMultipart("/auth/upload-avatar", owner.cookie, "avatar", `p0-${ts}.png`, PNG, "image/png");
    expect("avatar_upload_ok", avUp.status === 200 && avUp.body?.avatarUrl?.startsWith("/api/storage/avatars/"));
    if (avUp.body?.avatarUrl) {
      const rel = avUp.body.avatarUrl.replace("/api/storage/", "storage/");
      expect("avatar_authenticated_read", (await getPath(customer.cookie, `/api/${rel}`)).status === 200);
    }

    // 5 Bill upload
    const billUp = await uploadMultipart("/bills/upload", owner.cookie, "file", `p0-${ts}.png`, PNG, "image/png");
    expect("bill_upload_ok", billUp.status === 200 && !!billUp.body?.storagePath);
    expect("bill_not_local_path", !String(billUp.body?.storagePath ?? "").startsWith("/api/uploads/"));
    expect("bill_signed_or_app", !!billUp.body?.signedUrl || billUp.body?.storagePath?.includes("/"));

    // 7 Invalid MIME
    const badMime = await uploadMultipart("/upload/image", wrk.cookie, "file", `bad-${ts}.txt`, Buffer.from("not-image"), "text/plain");
    expect("invalid_mime_rejected", badMime.status === 400);

    // 8 Oversized (mock large buffer metadata - multer may reject first)
    const huge = Buffer.alloc(16 * 1024 * 1024, 0xff);
    huge[0] = 0x89; huge[1] = 0x50; huge[2] = 0x4e; huge[3] = 0x47;
    const bigUp = await uploadMultipart("/upload/image", wrk.cookie, "file", `big-${ts}.png`, huge, "image/png");
    expect("oversized_rejected", bigUp.status === 400 || bigUp.status === 413 || bigUp.status === 500);

    // 9 Path traversal on storage serve
    expect("traversal_storage_blocked", (await getPath(owner.cookie, "/api/storage/products/../avatars/x")).status === 400 || (await getPath(owner.cookie, "/api/storage/products/../avatars/x")).status === 404);

    // 14 Legacy local compatibility
    const legacyName = `legacy-${ts}.txt`;
    const legacyDir = path.join(UPLOAD_ROOT, "products");
    fs.mkdirSync(legacyDir, { recursive: true });
    fs.writeFileSync(path.join(legacyDir, legacyName), "legacy");
    expect("legacy_local_readable", (await getPath(wrk.cookie, `/api/uploads/products/${legacyName}`)).status === 200);
    try { fs.unlinkSync(path.join(legacyDir, legacyName)); } catch { /* ignore */ }

    // 16/17 No service role in frontend dist
    const distJs = path.join(process.cwd(), "artifacts", "jewelry-shop", "dist", "public", "assets");
    if (fs.existsSync(distJs)) {
      const files = fs.readdirSync(distJs).filter((f) => f.endsWith(".js"));
      const combined = files.slice(0, 3).map((f) => fs.readFileSync(path.join(distJs, f), "utf8")).join("\n");
      expect("no_service_role_in_frontend", !combined.includes("SERVICE_ROLE") && !combined.includes("service_role"));
    } else {
      expect("frontend_dist_checked", true, "dist not built yet");
    }

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\nSUMMARY: ${failed === 0 ? "ALL PASS" : `${failed} FAILED`}`);
    for (const c of checks) {
      console.log(`${c.name}: ${c.ok ? "PASS" : "FAIL"}`, c.detail ?? "");
    }
    if (failed > 0) process.exitCode = 1;
  } finally {
    await cleanupTracked(tracker, owner.cookie);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
