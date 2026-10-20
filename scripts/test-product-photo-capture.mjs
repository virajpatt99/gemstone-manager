/**
 * Product add/edit keeps gallery upload and adds a separate camera capture.
 * Run: node scripts/test-product-photo-capture.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const picker = readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/ProductPhotoPicker.tsx"), "utf8");
const createPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/products/new.tsx"), "utf8");
const editPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/products/detail.tsx"), "utf8");
const upload = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/productImageUpload.ts"), "utf8");

let failed = 0;
function check(name, ok) {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}`);
  if (!ok) failed++;
}

check("camera input uses capture", picker.includes('capture="environment"') && picker.includes('data-testid="product-photo-camera-input"'));
const galleryInput = picker.slice(picker.lastIndexOf("<input", picker.indexOf('data-testid="product-photo-gallery-input"')), picker.indexOf('data-testid="product-photo-gallery-input"'));
check("gallery input has no capture", !galleryInput.includes("capture"));
check("preview confirms before accept", picker.includes('data-testid="product-photo-preview"') && picker.includes('data-testid="product-photo-confirm"') && picker.includes("retakePhoto"));
check("add product uses the picker", createPage.includes("<ProductPhotoPicker") && createPage.includes("uploadProductImage"));
check("edit product uses the picker with product id", editPage.includes("<ProductPhotoPicker") && editPage.includes("productId: id"));
check("upload still sends product id", upload.includes('formData.append("productId", String(options.productId))'));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll product photo capture checks passed");
