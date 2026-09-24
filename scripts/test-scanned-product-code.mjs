/**
 * Scanned product code normalization + engine selection (no camera).
 */
import {
  normalizeScannedProductCode,
  selectCameraScanEngineFromCapabilities,
  isSecureCameraContext,
  isCameraApiAvailable,
  hasNativeBarcodeDetector,
} from "../artifacts/jewelry-shop/src/lib/scannedProductCode.ts";

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

// A. BarcodeDetector + qr_code → native
check(
  "engine_native_with_qr",
  selectCameraScanEngineFromCapabilities(true, true) === "barcode_detector",
);

// B. BarcodeDetector without qr_code → ZXing
check(
  "engine_zxing_no_qr",
  selectCameraScanEngineFromCapabilities(true, false) === "zxing",
);

// C. No BarcodeDetector → ZXing
check(
  "engine_zxing_no_detector",
  selectCameraScanEngineFromCapabilities(false, false) === "zxing",
);

// D. MLJ QR payload
check("mlj_qr_plain", normalizeScannedProductCode("MLJ00001432") === "MLJ00001432");
check("mlj_qr_trim", normalizeScannedProductCode("  MLJ00001432  ") === "MLJ00001432");
check("mlj_qr_embedded", normalizeScannedProductCode("https://shop.example/x?code=MLJ00001432") === "MLJ00001432");

// E. MLJ / legacy barcode payload
check("mlj_barcode", normalizeScannedProductCode("MLJ000837") === "MLJ000837");
check("legacy_barcode", normalizeScannedProductCode("E2E-123-ABC") === "E2E-123-ABC");

// F. Arbitrary QR text rejected
check("reject_empty", normalizeScannedProductCode("") === null);
check("reject_random_qr", normalizeScannedProductCode("hello world random qr") === null);
check("reject_script", normalizeScannedProductCode("<script>alert(1)</script>") === null);

// G. Insecure context (Node has no secure window)
check("insecure_context_node", isSecureCameraContext() === false);

check("camera_api_node", isCameraApiAvailable() === false);
check("detector_node", hasNativeBarcodeDetector() === false);

if (failed) {
  console.error(`FAILED: ${failed}`);
  process.exit(1);
}
console.log("ALL_SCANNED_PRODUCT_CODE_CHECKS_PASS");
