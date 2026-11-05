/**
 * Source checks: Camera uses live getUserMedia modal; Gallery uses file input without capture=.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed++;
}

const capture = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/components/ProductPhotoCapture.tsx"),
  "utf8",
);
const live = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/components/LiveCameraCapture.tsx"),
  "utf8",
);
const detail = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/pages/purchases/detail.tsx"),
  "utf8",
);
const purchaseNew = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/pages/purchases/new.tsx"),
  "utf8",
);

check("product_photo_imports_live_camera", capture.includes("LiveCameraCapture"));
check("product_photo_no_capture_attr_file_input", !capture.includes('capture="environment"'));
check("product_photo_gallery_input_exists", capture.includes('data-testid="product-photo-gallery-input"'));
check("product_photo_camera_opens_modal", capture.includes("setCameraOpen(true)"));
check("live_camera_uses_getUserMedia", live.includes("getUserMedia"));
check("live_camera_prefers_environment", live.includes('facingMode: { ideal: "environment" }'));
check("live_camera_stops_tracks", live.includes("getTracks()") && live.includes(".stop()"));
check("live_camera_permission_denied_message", live.includes("cameraPermissionDenied"));
check("purchase_detail_uses_product_photo_capture", detail.includes("ProductPhotoCapture"));
check("purchase_new_uses_live_camera", purchaseNew.includes("LiveCameraCapture"));
check("purchase_new_restock_no_capture_attr", !purchaseNew.includes('capture="environment"'));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll product photo camera/gallery checks passed");
