/**
 * E2E: Duplicate product barcode rejected at API level.
 * Run: node scripts/e2e-barcode-uniqueness.mjs
 */
import {
  api,
  cleanupTracked,
  createTracker,
  e2eBarcode,
  e2eName,
  loginOwner,
  makeExpect,
  track,
} from "./e2e-helpers.mjs";

async function main() {
  const tracker = createTracker();
  const checks = [];
  const expect = makeExpect(checks);
  const owner = await loginOwner();
  const sharedBarcode = e2eBarcode("UNIQ-SHARED");

  try {
    const first = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Barcode A"),
        category: "rings",
        weight: "0.12",
        purity: "22K",
        barcode: sharedBarcode,
        metal_type: "gold",
      }),
    });
    track(tracker, "products", first.body?.id);
    expect("01_first_created", first.status === 201);

    const second = await api("/products", owner.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: e2eName("Barcode B"),
        category: "rings",
        weight: "0.12",
        purity: "22K",
        barcode: sharedBarcode,
        metal_type: "gold",
      }),
    });
    expect("02_duplicate_rejected", second.status === 409, `status=${second.status}`);

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\nSUMMARY: ${failed === 0 ? "ALL PASS" : `${failed} FAILED`} (${checks.length} checks)`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await cleanupTracked(tracker, owner.cookie);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
