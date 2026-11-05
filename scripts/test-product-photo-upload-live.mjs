/**
 * Live product photo upload tests against local API + gemstone_bizref_verify.
 * Requires API on :8080 with STORAGE_MOCK=1 (or real storage).
 *
 *   node scripts/test-product-photo-upload-live.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  api,
  createProductWithStock,
  createTracker,
  cleanupTracked,
  e2eName,
  e2eBarcode,
  loginOwner,
  track,
} from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const results = [];

function check(id, name, ok, detail = "") {
  results.push({ id, name, status: ok ? "PASS" : "FAIL", detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${id}] ${name}${detail ? ` — ${detail}` : ""}`);
}

function largerJpegFile() {
  const sample = path.join(root, "artifacts/jewelry-shop/public/logo.jpeg");
  if (fs.existsSync(sample)) {
    return { buffer: fs.readFileSync(sample), name: "jewellery-sample.jpeg", type: "image/jpeg" };
  }
  // Minimal JPEG fallback
  const buf = Buffer.from(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxAQEBUQEBAVFRUVFRUVFRUVFRUVFRUWFxUVFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGxAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAEAAQMBIgACEQEDEQH/xAAXAAADAQAAAAAAAAAAAAAAAAAAAQID/8QAFhEBAQEAAAAAAAAAAAAAAAAAAAER/9oADAMBAAIQAxAAAAGfAP/EABYRAQEBAAAAAAAAAAAAAAAAAAABEf/aAAgBAQABBQL/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/AX//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/AX//xAAUEAEAAAAAAAAAAAAAAAAAAAAg/9oACAEBAAY/An//xAAUEAEAAAAAAAAAAAAAAAAAAAAg/9oACAEBAAE/IX//2gAMAwEAAgADAAAAEP8A/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABPxB//9k=",
    "base64",
  );
  return { buffer: buf, name: "tiny.jpeg", type: "image/jpeg" };
}

async function uploadImage(cookie, file, productId) {
  const fd = new FormData();
  fd.append("file", new Blob([file.buffer], { type: file.type }), file.name);
  if (productId != null) fd.append("productId", String(productId));
  const res = await fetch("http://127.0.0.1:8080/api/upload/image", {
    method: "POST",
    headers: { Cookie: cookie },
    body: fd,
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function main() {
  const tracker = createTracker();
  const owner = await loginOwner();
  check("L0", "Owner login", !!owner?.cookie);

  const created = await createProductWithStock(owner.cookie, {
    name: e2eName("Photo Product"),
    category: "rings",
    weight: "2.5",
    purity: "22K",
    quantity: 2,
    barcode: e2eBarcode("PHOTO"),
    metal_type: "gold",
  });
  const product = created.body ?? created.product ?? created;
  const productId = product?.id;
  track(tracker, "products", productId);
  check("L1", "Create product for photo tests", created.status === 201 && !!productId, `status=${created.status} id=${productId}`);

  const file = largerJpegFile();
  const up = await uploadImage(owner.cookie, file, productId);
  check(
    "L2",
    "Upload image to storage (product-bound)",
    up.status === 200 && typeof up.body.url === "string" && String(up.body.url).includes(`products/${productId}`),
    `status=${up.status} url=${up.body.url ?? up.body.error}`,
  );

  const attach = await api(`/products/${productId}/images`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ url: up.body.url }),
  });
  check(
    "L3",
    "Attach image to product",
    attach.status === 201 && attach.body?.id && attach.body?.url,
    `status=${attach.status}`,
  );

  const got = await api(`/products/${productId}`, owner.cookie);
  const images = got.body?.images ?? [];
  check(
    "L4",
    "Image persisted and associated on product GET",
    images.some((img) => img.url === up.body.url || img.id === attach.body.id),
    `imageCount=${images.length}`,
  );
  check("L5", "Immediate visibility after save (GET returns image)", images.length >= 1);

  // Restock with same image URL — should not duplicate image row
  const restock = await api("/purchases", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      billNumber: `E2E-PHOTO-RS-${Date.now()}`,
      purchaseDate: new Date().toISOString().slice(0, 10),
      supplierName: e2eName("Photo Supplier"),
      totalAmount: 12500,
      amountPaid: 0,
      gstAmount: 0,
      items: [
        {
          intakeType: "restock",
          productId,
          pcs: 1,
          netWeight: "2.5",
          grossWeight: "2.5",
          purity: "22K",
          metalType: "gold",
          metalRate: "5000",
          metalValue: 12500,
          makingChargeType: "fixed",
          makingChargeValue: "0",
          makingChargeAmount: 0,
          gstAmount: 0,
          gstPercent: "0",
          lineTotal: 12500,
          imageUrls: [up.body.url],
        },
      ],
    }),
  });
  if (restock.status === 201 || restock.status === 200) {
    track(tracker, "purchases", restock.body?.id);
    const after = await api(`/products/${productId}`, owner.cookie);
    const urls = (after.body?.images ?? []).map((i) => i.url);
    const sameUrlCount = urls.filter((u) => u === up.body.url).length;
    check(
      "L6",
      "Restock reuses product; duplicate image URL skipped",
      after.body?.id === productId && sameUrlCount === 1,
      `sameUrlCount=${sameUrlCount}`,
    );
  } else {
    check("L6", "Restock reuses product; duplicate image URL skipped", false, `status=${restock.status} err=${restock.body?.error}`);
  }

  const up2 = await uploadImage(owner.cookie, file, productId);
  const attach2 = await api(`/products/${productId}/images`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ url: up2.body.url }),
  });
  check("L7", "Second image upload+attach (gallery replacement)", attach2.status === 201, `status=${attach2.status}`);
  if (attach2.body?.id) {
    const primary = await api(`/products/${productId}/images/${attach2.body.id}/primary`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({}),
    });
    check("L8", "Set replacement image as primary", primary.status === 200, `status=${primary.status}`);
  } else {
    check("L8", "Set replacement image as primary", false, "no image id");
  }

  const bad = await api(`/products/${productId}/images`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ url: "/api/storage/products/999999/not-bound.jpg" }),
  });
  check("L9", "Failure: reject unbound/foreign image URL", bad.status === 400, `status=${bad.status} err=${bad.body?.error}`);

  const emptyFd = new FormData();
  const emptyRes = await fetch("http://127.0.0.1:8080/api/upload/image", {
    method: "POST",
    headers: { Cookie: owner.cookie },
    body: emptyFd,
  });
  check("L10", "Failure: upload without file", emptyRes.status >= 400, `status=${emptyRes.status}`);

  const prepareSrc = fs.readFileSync(
    path.join(root, "artifacts/jewelry-shop/src/lib/prepareProductImageUpload.ts"),
    "utf8",
  );
  check(
    "L11",
    "Image prep keeps JPEG colour path (q=0.8, edge=1600)",
    prepareSrc.includes("JPEG_QUALITY = 0.8") && prepareSrc.includes("MAX_EDGE_PX = 1600"),
  );

  // Purchase detail enrichment includes productImages
  if (restock.body?.id) {
    const detail = await api(`/purchases/${restock.body.id}`, owner.cookie);
    const item = (detail.body?.items ?? []).find((it) => it.product_id === productId || it.productId === productId);
    check(
      "L12",
      "Purchase detail returns productImages for restock line",
      detail.status === 200 && Array.isArray(item?.productImages) && item.productImages.length >= 1,
      `status=${detail.status} images=${item?.productImages?.length}`,
    );
  } else {
    check("L12", "Purchase detail returns productImages for restock line", false, "no restock purchase");
  }

  // Delete one gallery image (replacement cleanup)
  const beforeDelete = await api(`/products/${productId}`, owner.cookie);
  const deletable = (beforeDelete.body?.images ?? []).find((img) => img.id === attach.body?.id) ?? (beforeDelete.body?.images ?? [])[0];
  if (deletable?.id) {
    const del = await api(`/products/${productId}/images/${deletable.id}`, owner.cookie, { method: "DELETE" });
    const afterDel = await api(`/products/${productId}`, owner.cookie);
    const stillThere = (afterDel.body?.images ?? []).some((img) => img.id === deletable.id);
    check(
      "L13",
      "Delete product image removes gallery row",
      del.status === 200 && !stillThere,
      `status=${del.status} stillThere=${stillThere}`,
    );
  } else {
    check("L13", "Delete product image removes gallery row", false, "no image to delete");
  }

  // Soft retry: failed attach then successful re-upload
  const retryUp = await uploadImage(owner.cookie, file, productId);
  const retryFail = await api(`/products/${productId}/images`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ url: "/api/storage/products/1/foreign-not-allowed.jpg" }),
  });
  const retryOk = await api(`/products/${productId}/images`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({ url: retryUp.body.url }),
  });
  check(
    "L14",
    "After failed attach, retry with valid product-bound URL succeeds",
    retryFail.status === 400 && retryOk.status === 201,
    `fail=${retryFail.status} ok=${retryOk.status}`,
  );

  await cleanupTracked(tracker, owner.cookie);

  const outDir = path.join(root, "scripts", "output");
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outPath = path.join(outDir, `product-photo-live-${stamp}.json`);
  const summary = {
    generatedAt: new Date().toISOString(),
    pass: results.filter((r) => r.status === "PASS").length,
    fail: results.filter((r) => r.status === "FAIL").length,
    results,
  };
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ outPath, pass: summary.pass, fail: summary.fail }, null, 2));
  if (summary.fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
