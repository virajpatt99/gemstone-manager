import { api, cleanupTracked, createTracker, e2eBarcode, loginOwner, track, createProductWithStock } from "./e2e-helpers.mjs";

const tracker = createTracker();
let exitCode = 0;
let passed = 0;
let failed = 0;

function check(name, cond) {
  if (cond) {
    passed += 1;
    console.log(`PASS: ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL: ${name}`);
    exitCode = 1;
  }
}

try {
  const owner = await loginOwner();
  if (owner.status !== 200) {
    console.log("E2E_PRODUCT_PURITY: FAIL (login)", owner.status);
    process.exit(1);
  }
  console.log("LOGIN: OK");

  const rejectSilver22K = await createProductWithStock(owner.cookie, {
      name: "E2E-SILVER-Reject-22K",
      category: "earrings",
      weight: 0.1,
      purity: "22K",
      quantity: 1,
      metal_type: "silver",
      item_type_key: "jhumka",
    });
  check("Silver + 22K rejected", rejectSilver22K.status === 400);

  const rejectSilver18K = await createProductWithStock(owner.cookie, {
      name: "E2E-SILVER-Reject-18K",
      category: "earrings",
      weight: 0.1,
      purity: "18K",
      quantity: 1,
      metal_type: "silver",
    });
  check("Silver + 18K rejected", rejectSilver18K.status === 400);

  const goldEarring = await createProductWithStock(owner.cookie, {
      name: "E2E-GOLD-Earring",
      category: "earrings",
      weight: 0.12,
      purity: "22K",
      quantity: 1,
      metal_type: "gold",
      item_type_key: "jhumka",
      gross_weight: 0.13,
      barcode: e2eBarcode("G-EAR"),
  });
  track(tracker, "products", goldEarring.body?.id);
  check("Gold + 22K accepted", goldEarring.status === 201);
  check("Gold earring purity stored", goldEarring.body?.purity === "22K");
  check("Gold earring item key", goldEarring.body?.item_type_key === "jhumka");

  const silverEarring = await createProductWithStock(owner.cookie, {
      name: "E2E-SILVER-Earring",
      category: "earrings",
      weight: 0.08,
      purity: "925",
      quantity: 1,
      metal_type: "silver",
      item_type_key: "jhumka",
      barcode: e2eBarcode("S-EAR"),
  });
  track(tracker, "products", silverEarring.body?.id);
  check("Silver + 925 accepted", silverEarring.status === 201);
  check("Silver earring purity normalized", silverEarring.body?.purity === "925");

  const goldRing = await createProductWithStock(owner.cookie, {
      name: "E2E-GOLD-Ring",
      category: "rings",
      weight: 0.05,
      purity: "22K",
      quantity: 1,
      metal_type: "gold",
      item_type_key: "vinti",
      barcode: e2eBarcode("G-RING"),
  });
  track(tracker, "products", goldRing.body?.id);
  check("Gold ring created", goldRing.status === 201);

  const silverPayal = await createProductWithStock(owner.cookie, {
      name: "E2E-SILVER-Payal",
      category: "bangles",
      weight: 0.25,
      purity: "925",
      quantity: 1,
      metal_type: "silver",
      item_type_key: "payal",
      barcode: e2eBarcode("S-PAY"),
  });
  track(tracker, "products", silverPayal.body?.id);
  check("Silver payal created", silverPayal.status === 201);

  if (goldEarring.body?.id) {
    const search = await api("/products?search=E2E-GOLD-Earring", owner.cookie);
    const found = Array.isArray(search.body) && search.body.some((p) => p.id === goldEarring.body.id);
    check("Gold product searchable", found);

    const getOne = await api(`/products/${goldEarring.body.id}`, owner.cookie);
    check("Gold product detail", getOne.status === 200 && getOne.body?.metal_type === "gold");

    const patchReject = await api(`/products/${silverEarring.body.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ purity: "22K" }),
    });
    check("PATCH Silver to 22K rejected", patchReject.status === 400);
  }

  console.log(`\nE2E_PRODUCT_PURITY: ${exitCode === 0 ? "PASS" : "FAIL"} (${passed} passed, ${failed} failed)`);
} catch (err) {
  console.error("E2E_PRODUCT_PURITY: ERROR", err);
  exitCode = 1;
} finally {
  await cleanupTracked(tracker);
  process.exit(exitCode);
}
