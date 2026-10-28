/**
 * Acceptance: handover snapshot survives gallery delete (gemstone_bizref_verify + STORAGE_MOCK).
 * Does not delete linked sales. No production storage.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalBizrefEnv } from "../lib/load-local-bizref-env.mjs";
import { connectionStringForLocalPool } from "../lib/business-ref-local-db.mjs";
import { api, e2eName, e2eIdempotencyKey, loginOwner } from "../e2e-helpers.mjs";
import { computeSaleLineItem } from "../../artifacts/api-server/src/lib/saleCalculation.ts";
import {
  handoverImagePathPrefix,
  isHandoverSnapshotObjectPath,
} from "../../artifacts/api-server/src/lib/handoverImageSnapshot.ts";
import { parseApiStorageUrl } from "../../artifacts/api-server/src/lib/storageRefs.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
loadLocalBizrefEnv(root);
process.env.DATABASE_URL = connectionStringForLocalPool(
  process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim()
    || "postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify",
);

const red = fs.readFileSync(path.join(root, "scripts/reports/_accept-red.png"));
const blue = fs.readFileSync(path.join(root, "scripts/reports/_accept-blue.png"));
const green = fs.readFileSync(path.join(root, "scripts/reports/_accept-green.png"));

let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
};

async function upload(cookie, productId, buf, name) {
  const form = new FormData();
  form.append("file", new Blob([buf], { type: "image/png" }), name);
  form.append("productId", String(productId));
  const res = await fetch("http://127.0.0.1:8080/api/upload/image", {
    method: "POST",
    headers: { Cookie: cookie },
    body: form,
  });
  const body = await res.json();
  if (res.status !== 200) throw new Error(`upload ${res.status} ${JSON.stringify(body)}`);
  return body;
}

async function fetchImg(cookie, url) {
  if (!url) return { status: 0, bytes: 0, png: false };
  const res = await fetch(`http://127.0.0.1:8080${url}`, { headers: { Cookie: cookie } });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, bytes: buf.length, png: buf[0] === 0x89 };
}

const health = await fetch("http://127.0.0.1:8080/api/healthz").then((r) => r.json());
check("api_database_verify", health.database === "gemstone_bizref_verify", health.database);
if (health.database !== "gemstone_bizref_verify") process.exit(2);

const owner = await loginOwner();
const stamp = Date.now();

const product = await api("/products", owner.cookie, {
  method: "POST",
  body: JSON.stringify({
    name: e2eName("Handover durable gallery"),
    category: "rings",
    weight: 1.55,
    purity: "22K",
    quantity: 1,
    metal_type: "gold",
    making_charge: 250,
    making_charge_type: "fixed",
    origin_type: "bill_only",
  }),
});
check("product_created", product.status === 201, String(product.status));

const u1 = await upload(owner.cookie, product.body.id, red, "primary-red.png");
const u2 = await upload(owner.cookie, product.body.id, blue, "alt-blue.png");
const a1 = await api(`/products/${product.body.id}/images`, owner.cookie, {
  method: "POST",
  body: JSON.stringify({ url: u1.url }),
});
const a2 = await api(`/products/${product.body.id}/images`, owner.cookie, {
  method: "POST",
  body: JSON.stringify({ url: u2.url }),
});
check("gallery_two_photos", a1.status === 201 && a2.status === 201, `${a1.status}/${a2.status}`);
check("gallery_urls_http_200", (await fetchImg(owner.cookie, u1.url)).status === 200
  && (await fetchImg(owner.cookie, u2.url)).status === 200);

const customers = await api("/customers", owner.cookie);
const customerId = customers.body?.[0]?.id;
const order = await api("/custom-orders", owner.cookie, {
  method: "POST",
  body: JSON.stringify({
    customerId,
    description: e2eName("Handover durable order"),
    category: "rings",
    status: "requested",
  }),
});
await api(`/custom-orders/${order.body.id}`, owner.cookie, {
  method: "PATCH",
  body: JSON.stringify({ status: "bill_draft", productId: product.body.id }),
});

const line = computeSaleLineItem({
  pcs: 1, netWeight: "1.550", makingChargeType: "fixed", makingChargeValue: "250", productWeight: "1.550",
}, 11000);
const sale = await api("/sales", owner.cookie, {
  method: "POST",
  body: JSON.stringify({
    customerId,
    saleDate: new Date().toISOString().slice(0, 10),
    metalRate: 11000,
    idempotencyKey: e2eIdempotencyKey("handover-durable"),
    advancePaid: 0,
    gstAmount: line.gstAmount,
    totalAmount: line.lineTotal,
    customOrderId: order.body.id,
    items: [{
      productId: product.body.id, pcs: 1, netWeight: "1.550", grossWeight: "1.550",
      purity: "22K", metalType: "gold", makingChargeType: "fixed", makingChargeValue: "250",
      metalValue: line.metalValue, makingChargeAmount: line.makingChargeAmount,
      taxableValue: line.taxableValue, gstAmount: line.gstAmount, lineTotal: line.lineTotal,
      description: product.body.name,
    }],
  }),
});
check("sale_fulfils_order", sale.status === 201, `${sale.status} ${sale.body?.error ?? ""}`);

const fulfilled = await api(`/custom-orders/${order.body.id}`, owner.cookie);
const handoverUrl = fulfilled.body?.handoverImageUrl || fulfilled.body?.handover_image_url;
check("handover_url_saved", typeof handoverUrl === "string" && handoverUrl.length > 0, String(handoverUrl));
const parsed = handoverUrl ? parseApiStorageUrl(handoverUrl) : null;
check(
  "handover_is_immutable_copy",
  !!parsed && parsed.objectPath.startsWith(handoverImagePathPrefix(order.body.id) + "/")
    && isHandoverSnapshotObjectPath(parsed.objectPath),
  parsed?.objectPath ?? "(none)",
);
check("handover_differs_from_gallery_primary", handoverUrl !== u1.url, `${handoverUrl} vs ${u1.url}`);
const beforeDelete = await fetchImg(owner.cookie, handoverUrl);
check("handover_http_200_before_delete", beforeDelete.status === 200 && beforeDelete.png, JSON.stringify(beforeDelete));

// Change primary then delete original gallery photo used at fulfilment
await api(`/products/${product.body.id}/images/${a2.body.id}/primary`, owner.cookie, { method: "POST" });
const delOrig = await api(`/products/${product.body.id}/images/${a1.body.id}`, owner.cookie, { method: "DELETE" });
check("delete_original_gallery_photo", delOrig.status === 200, String(delOrig.status));

const galleryPrimaryGone = await fetchImg(owner.cookie, u1.url);
check("gallery_primary_object_removed", galleryPrimaryGone.status === 404, String(galleryPrimaryGone.status));

const after = await api(`/custom-orders/${order.body.id}`, owner.cookie);
const handoverAfter = after.body?.handoverImageUrl || after.body?.handover_image_url;
check("handover_url_unchanged", handoverAfter === handoverUrl, String(handoverAfter));
const afterFetch = await fetchImg(owner.cookie, handoverAfter);
check("handover_http_200_after_gallery_delete", afterFetch.status === 200 && afterFetch.png, JSON.stringify(afterFetch));

const remaining = await api(`/products/${product.body.id}`, owner.cookie);
check(
  "remaining_gallery_photo_ok",
  (remaining.body?.images || []).length === 1
    && (await fetchImg(owner.cookie, remaining.body.images[0].url)).status === 200,
  JSON.stringify(remaining.body?.images?.map((i) => i.url)),
);

// Delete remaining gallery photo (not a handover ref) — normal cleanup still works
const remId = remaining.body?.images?.[0]?.id;
const delRem = await api(`/products/${product.body.id}/images/${remId}`, owner.cookie, { method: "DELETE" });
check("delete_non_handover_gallery_photo", delRem.status === 200, String(delRem.status));
check(
  "non_handover_gallery_object_removed",
  (await fetchImg(owner.cookie, u2.url)).status === 404,
);

// Orders without snapshot remain accessible
const bare = await api("/custom-orders", owner.cookie, {
  method: "POST",
  body: JSON.stringify({
    customerId,
    description: e2eName("No snapshot open order"),
    category: "rings",
    status: "requested",
  }),
});
const bareGet = await api(`/custom-orders/${bare.body.id}`, owner.cookie);
check(
  "order_without_snapshot_accessible",
  bareGet.status === 200
    && !(bareGet.body?.handoverImageUrl || bareGet.body?.handover_image_url),
  String(bareGet.status),
);

// Missing image still 404
const missing = await fetchImg(owner.cookie, `/api/storage/products/products/${product.body.id}/missing-${stamp}.png`);
check("missing_image_404", missing.status === 404, String(missing.status));

// Historical-style: shared gallery URL as handover must not be purged
const histProduct = await api("/products", owner.cookie, {
  method: "POST",
  body: JSON.stringify({
    name: e2eName("Historical shared handover"),
    category: "rings",
    weight: 1.0,
    purity: "22K",
    quantity: 1,
    metal_type: "gold",
    making_charge: 100,
    making_charge_type: "fixed",
    origin_type: "bill_only",
  }),
});
const uh = await upload(owner.cookie, histProduct.body.id, green, "hist.png");
const ah = await api(`/products/${histProduct.body.id}/images`, owner.cookie, {
  method: "POST",
  body: JSON.stringify({ url: uh.url }),
});
// Simulate pre-fix historical snapshot pointing at gallery URL via SQL helper through a fulfilled order
// that falls back when copy fails — instead force-ref by creating order and patching via API if available.
// Use sale fulfilment with STORAGE_MOCK (copy succeeds). For historical guard, insert via raw:
// We already protect by URL equality; create a fulfilled order then manually set handover to gallery URL
// using a second fulfil path is hard. Instead: create order, fulfil (gets copy), then also attach
// isUrlReferenced test by fulfilling with mock disabled is N/A.
// Direct DB update via e2e withDbClient:
const { withDbClient } = await import("../e2e-helpers.mjs");
const histOrder = await api("/custom-orders", owner.cookie, {
  method: "POST",
  body: JSON.stringify({
    customerId,
    description: e2eName("Historical gallery URL snapshot"),
    category: "rings",
    status: "requested",
  }),
});
await withDbClient(async (client) => {
  await client.query(
    `UPDATE custom_orders SET status = 'fulfilled', handover_image_url = $1, fulfilled_date = CURRENT_DATE WHERE id = $2`,
    [uh.url, histOrder.body.id],
  );
});
const delHistGallery = await api(
  `/products/${histProduct.body.id}/images/${ah.body.id}`,
  owner.cookie,
  { method: "DELETE" },
);
check("delete_gallery_when_historical_handover_refs_it", delHistGallery.status === 200);
const histFetch = await fetchImg(owner.cookie, uh.url);
check(
  "historical_shared_handover_blob_kept",
  histFetch.status === 200 && histFetch.png,
  JSON.stringify(histFetch),
);
const histCo = await api(`/custom-orders/${histOrder.body.id}`, owner.cookie);
check(
  "historical_handover_url_preserved",
  (histCo.body?.handoverImageUrl || histCo.body?.handover_image_url) === uh.url,
);

if (failed) {
  console.error(`HANDOVER_SNAPSHOT_ACCEPT_FAIL ${failed}`);
  process.exit(1);
}
console.log("HANDOVER_SNAPSHOT_ACCEPT_PASS");
