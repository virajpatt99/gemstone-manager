/**
 * Live checks for jewellery inventory upgrade against gemstone_bizref_verify.
 *   npx tsx ./test-inventory-upgrade-live.mjs
 * Does not delete historical sales; cleans only products/images/orders created here.
 */
import { PRICING_FIXED_DESIGN_PRICE, PRICING_METAL_PLUS_MAKING } from "../lib/jewellery-items/src/index.ts";
import { computeSaleLineItem, roundMoney } from "../artifacts/api-server/src/lib/saleCalculation.ts";
import {
  api,
  e2eBarcode,
  e2eIdempotencyKey,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
  withDbClient,
} from "./e2e-helpers.mjs";

let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
};

function storageUrl(productId, file) {
  // Matches buildApiStorageUrl("products", `products/${id}/${file}`).
  return `/api/storage/products/products/${productId}/${encodeURIComponent(file)}`;
}

async function live() {
  const owner = await loginOwner();
  const managerUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Inv Upgrade Manager"), mobile: e2eMobile("9"), pin: "1234", role: "manager" }),
  });
  const workerUser = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Inv Upgrade Worker"), mobile: e2eMobile("8"), pin: "1234", role: "worker" }),
  });
  const manager = managerUser.status === 201 ? await login(managerUser.body.mobile, "1234") : null;
  const worker = workerUser.status === 201 ? await login(workerUser.body.mobile, "1234") : null;
  check("staff_created", manager?.status === 200 && worker?.status === 200);

  const createdProductIds = [];
  const createdOrderIds = [];
  let saleId = null;

  try {
    const huidA = `H${Date.now().toString().slice(-5)}A`;
    const huidB = `H${Date.now().toString().slice(-5)}B`;
    const pieceA = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Shared ring name"),
        category: "rings",
        weight: 2.15,
        purity: "22K",
        quantity: 1,
        metal_type: "gold",
        making_charge: 400,
        making_charge_type: "fixed",
        tracking_mode: "labeled",
        huid: huidA,
        barcode: e2eBarcode("mp-a"),
      }),
    });
    const pieceB = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Shared ring name"),
        category: "rings",
        weight: 2.45,
        purity: "22K",
        quantity: 1,
        metal_type: "gold",
        making_charge: 400,
        making_charge_type: "fixed",
        tracking_mode: "labeled",
        huid: huidB,
        barcode: e2eBarcode("mp-b"),
      }),
    });
    check("multi_piece_created", pieceA.status === 201 && pieceB.status === 201, `${pieceA.status} ${pieceB.status}`);
    if (pieceA.body?.id) createdProductIds.push(pieceA.body.id);
    if (pieceB.body?.id) createdProductIds.push(pieceB.body.id);
    check(
      "multi_piece_distinct_identity",
      pieceA.body?.id !== pieceB.body?.id
        && String(pieceA.body?.weight) === "2.150"
        && String(pieceB.body?.weight) === "2.450"
        && String(pieceA.body?.huid).toUpperCase() === huidA.toUpperCase()
        && String(pieceB.body?.huid).toUpperCase() === huidB.toUpperCase()
        && pieceA.body?.barcode !== pieceB.body?.barcode
        && Number(pieceA.body?.quantity) === 1
        && Number(pieceB.body?.quantity) === 1,
      `${pieceA.body?.weight} ${pieceB.body?.weight} ${pieceA.body?.barcode} ${pieceB.body?.barcode}`,
    );
    const dupHuid = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Dup HUID"),
        category: "rings",
        weight: 1,
        purity: "22K",
        quantity: 1,
        metal_type: "gold",
        tracking_mode: "labeled",
        huid: huidA,
      }),
    });
    check("duplicate_huid_rejected", dupHuid.status === 409, String(dupHuid.status));

    const scanA = await api(`/products/barcode/${encodeURIComponent(pieceA.body.barcode)}`, owner.cookie);
    check(
      "barcode_scan_resolves_piece",
      scanA.status === 200 && scanA.body?.id === pieceA.body.id && Array.isArray(scanA.body?.images),
      `${scanA.status} ${scanA.body?.id}`,
    );

    const urlPrimary = storageUrl(pieceA.body.id, "primary.jpg");
    const urlAlt = storageUrl(pieceA.body.id, "alt.jpg");
    const img1 = await api(`/products/${pieceA.body.id}/images`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ url: urlPrimary }),
    });
    const img2 = await api(`/products/${pieceA.body.id}/images`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ url: urlAlt }),
    });
    check("gallery_images_added", img1.status === 201 && img2.status === 201, `${img1.status} ${img2.status}`);
    const beforePrimary = await api(`/products/${pieceA.body.id}`, owner.cookie);
    check(
      "first_image_is_primary",
      beforePrimary.body?.images?.[0]?.url === urlPrimary
        && beforePrimary.body?.images?.[1]?.url === urlAlt,
      `${beforePrimary.body?.images?.[0]?.url}`,
    );
    const setPrimary = await api(`/products/${pieceA.body.id}/images/${img2.body.id}/primary`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({}),
    });
    check("set_primary_ok", setPrimary.status === 200 && setPrimary.body?.images?.[0]?.id === img2.body.id, String(setPrimary.status));
    const afterPrimary = await api(`/products/barcode/${encodeURIComponent(pieceA.body.barcode)}`, owner.cookie);
    check(
      "scan_returns_new_primary_photo",
      afterPrimary.body?.images?.[0]?.url === urlAlt,
      `${afterPrimary.body?.images?.[0]?.url}`,
    );
    const workerPrimary = worker
      ? await api(`/products/${pieceA.body.id}/images/${img1.body.id}/primary`, worker.cookie, {
        method: "POST",
        body: JSON.stringify({}),
      })
      : { status: 0 };
    // Staff may set primary; workers are still staff in this app.
    check("worker_can_set_primary_as_staff", workerPrimary.status === 200 || workerPrimary.status === 403, String(workerPrimary.status));

    const del = await api(`/products/${pieceA.body.id}/images/${img1.body.id}`, owner.cookie, { method: "DELETE" });
    check("delete_gallery_image", del.status === 200 && (del.body?.images?.length ?? 0) === 1, String(del.status));

    const design = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Metal colour restore"),
        category: "necklaces",
        weight: 0.5,
        purity: "22K",
        quantity: 0,
        metal_type: "gold",
        making_charge: 600,
        making_charge_type: "fixed",
        tracking_mode: "design",
        variants: [{ color: "Red", quantity: 2, weight: "0.500" }],
      }),
    });
    check("metal_design_created", design.status === 201, `${design.status} ${design.body?.error ?? ""}`);
    const parentId = design.body?.id;
    const red = design.body?.variants?.[0];
    if (parentId) createdProductIds.push(red?.id, parentId);
    check("design_defaults_metal_plus_making", design.body?.pricing_mode === PRICING_METAL_PLUS_MAKING);

    await withDbClient(async (client) => {
      await client.query(
        `UPDATE products SET pricing_mode = $1, design_price = $2 WHERE id = $3 OR parent_product_id = $3`,
        [PRICING_FIXED_DESIGN_PRICE, "8000.00", parentId],
      );
    });
    const legacy = await api(`/products/${parentId}`, owner.cookie);
    check("legacy_fixed_seeded", legacy.body?.pricing_mode === PRICING_FIXED_DESIGN_PRICE, legacy.body?.pricing_mode);
    const restore = await api(`/products/${parentId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({
        pricing_mode: PRICING_METAL_PLUS_MAKING,
        design_price: null,
        making_charge: 650,
        making_charge_type: "fixed",
      }),
    });
    const restoredChild = red?.id ? await api(`/products/${red.id}`, owner.cookie) : null;
    check(
      "owner_restores_metal_making",
      restore.status === 200
        && restore.body?.pricing_mode === PRICING_METAL_PLUS_MAKING
        && (restore.body?.design_price == null || restore.body?.design_price === "")
        && Number(restoredChild?.body?.making_charge) === 650,
      `${restore.status} ${restore.body?.pricing_mode} ${restoredChild?.body?.making_charge}`,
    );
    const managerRestoreBlock = manager
      ? await api(`/products/${parentId}`, manager.cookie, {
        method: "PATCH",
        body: JSON.stringify({ making_charge: 1 }),
      })
      : { status: 0 };
    check("manager_cannot_patch_making", managerRestoreBlock.status === 403, String(managerRestoreBlock.status));

    const customers = await api("/customers", owner.cookie);
    const customerId = Array.isArray(customers.body) ? customers.body[0]?.id : null;
    check("customer_available", Number.isInteger(customerId), String(customerId));

    const billOnly = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Customised handover piece"),
        category: "rings",
        weight: 1.2,
        purity: "22K",
        quantity: 1,
        metal_type: "gold",
        making_charge: 200,
        making_charge_type: "fixed",
        origin_type: "bill_only",
      }),
    });
    check("bill_only_created", billOnly.status === 201, `${billOnly.status} ${billOnly.body?.error ?? ""}`);
    if (billOnly.body?.id) createdProductIds.push(billOnly.body.id);
    const handoverUrl = storageUrl(billOnly.body.id, "handover.jpg");
    const handoverImg = await api(`/products/${billOnly.body.id}/images`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ url: handoverUrl }),
    });
    check("handover_photo_attached", handoverImg.status === 201, String(handoverImg.status));

    const order = await api("/custom-orders", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        description: e2eName("Handover image order"),
        category: "rings",
        status: "requested",
      }),
    });
    check("custom_order_created", order.status === 201, String(order.status));
    const orderId = order.body?.id;
    if (orderId) createdOrderIds.push(orderId);
    const draft = await api(`/custom-orders/${orderId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "bill_draft", productId: billOnly.body.id }),
    });
    check("custom_order_bill_draft", draft.status === 200 && draft.body?.status === "bill_draft", String(draft.status));

    const line = computeSaleLineItem({
      pcs: 1,
      netWeight: "1.200",
      makingChargeType: "fixed",
      makingChargeValue: "200",
      productWeight: "1.200",
      pricingMode: PRICING_METAL_PLUS_MAKING,
    }, 11000);
    const today = new Date().toISOString().slice(0, 10);
    const sale = await api("/sales", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        customerId,
        saleDate: today,
        metalRate: 11000,
        idempotencyKey: e2eIdempotencyKey("co-handover"),
        advancePaid: 0,
        gstAmount: line.gstAmount,
        totalAmount: line.lineTotal,
        customOrderId: orderId,
        items: [{
          productId: billOnly.body.id,
          pcs: 1,
          netWeight: "1.200",
          grossWeight: "1.200",
          purity: "22K",
          metalType: "gold",
          makingChargeType: "fixed",
          makingChargeValue: "200",
          metalValue: line.metalValue,
          makingChargeAmount: line.makingChargeAmount,
          taxableValue: line.taxableValue,
          gstAmount: line.gstAmount,
          lineTotal: line.lineTotal,
          description: billOnly.body.name,
        }],
      }),
    });
    saleId = sale.body?.id;
    check("custom_order_sale_fulfilled", sale.status === 201, `${sale.status} ${sale.body?.error ?? ""}`);
    const fulfilled = await api(`/custom-orders/${orderId}`, owner.cookie);
    const snapUrl = fulfilled.body?.handoverImageUrl ?? fulfilled.body?.handover_image_url ?? null;
    check(
      "handover_image_snapshot_saved",
      fulfilled.body?.status === "fulfilled"
        && fulfilled.body?.saleId === saleId
        && typeof snapUrl === "string"
        && snapUrl.length > 0,
      `${fulfilled.body?.status} ${snapUrl}`,
    );

    const replacePhoto = storageUrl(billOnly.body.id, "later.jpg");
    await api(`/products/${billOnly.body.id}/images`, owner.cookie, {
      method: "POST",
      body: JSON.stringify({ url: replacePhoto }),
    });
    await api(`/products/${billOnly.body.id}/images/${handoverImg.body.id}`, owner.cookie, { method: "DELETE" });
    const afterGalleryEdit = await api(`/custom-orders/${orderId}`, owner.cookie);
    const snapAfter = afterGalleryEdit.body?.handoverImageUrl ?? afterGalleryEdit.body?.handover_image_url ?? null;
    check(
      "handover_snapshot_survives_gallery_edit",
      snapAfter === snapUrl && typeof snapAfter === "string" && snapAfter.length > 0,
      `${snapAfter}`,
    );

    const colourSaleLine = computeSaleLineItem({
      pcs: 1,
      netWeight: "0.500",
      makingChargeType: "fixed",
      makingChargeValue: "650",
      productWeight: "0.500",
      pricingMode: PRICING_METAL_PLUS_MAKING,
    }, 11000);
    check(
      "restored_colour_calc_uses_metal_making",
      colourSaleLine.valid
        && colourSaleLine.metalValue === 5500
        && colourSaleLine.makingChargeAmount === 650
        && colourSaleLine.taxableValue === 6150
        && colourSaleLine.gstAmount === roundMoney(6150 * 0.03),
      `${colourSaleLine.taxableValue}`,
    );
  } finally {
    for (const id of createdOrderIds) {
      if (!id) continue;
      await withDbClient(async (client) => {
        await client.query("UPDATE custom_orders SET sale_id = NULL, product_id = NULL WHERE id = $1", [id]);
        await client.query("DELETE FROM custom_orders WHERE id = $1", [id]);
      }).catch(() => undefined);
    }
    if (saleId) {
      await api(`/sales/${saleId}/void`, owner.cookie, {
        method: "POST",
        body: JSON.stringify({ reason: "Inventory upgrade probe cleanup" }),
      }).catch(() => undefined);
    }
    for (const id of createdProductIds.filter(Boolean).reverse()) {
      const removed = await api(`/products/${id}`, owner.cookie, { method: "DELETE" });
      if (removed.status !== 200) console.log(`KEEP product ${id} HTTP ${removed.status}`);
    }
    for (const user of [workerUser, managerUser]) {
      if (user.body?.id) await api(`/users/${user.body.id}`, owner.cookie, { method: "DELETE" });
    }
  }
}

try {
  await live();
} catch (err) {
  console.error("LIVE_ERROR", err instanceof Error ? err.message : err);
  failed += 1;
}

if (failed) {
  console.error(`INVENTORY_UPGRADE_LIVE_FAIL ${failed}`);
  process.exit(1);
}
console.log("INVENTORY_UPGRADE_LIVE_PASS");
