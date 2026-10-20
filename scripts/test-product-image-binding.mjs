/**
 * Contract: product image path binding prevents retargeting another product's storage object.
 * No DB / no production writes.
 * Run: npm exec --prefix scripts tsx -- scripts/test-product-image-binding.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isProductBoundObjectPath,
  productImagePathPrefix,
  validateProductBoundImageUrl,
} from "../artifacts/api-server/src/lib/productImageBinding.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check("prefix_products_id", productImagePathPrefix(42) === "products/42");
check("bound_path_accepts_own", isProductBoundObjectPath("products/42/abc.jpg", 42));
check("bound_path_rejects_other", !isProductBoundObjectPath("products/99/abc.jpg", 42));
check("bound_path_rejects_unassigned", !isProductBoundObjectPath("products/unassigned/abc.jpg", 42));
check("bound_path_rejects_traversal", !isProductBoundObjectPath("products/42/../99/x.jpg", 42));

{
  const ok = validateProductBoundImageUrl("/api/storage/products/products/42/photo.jpg", 42);
  check("validate_ok_own_product", ok.ok === true);
}
{
  const bad = validateProductBoundImageUrl("/api/storage/products/products/99/photo.jpg", 42);
  check(
    "validate_rejects_other_product",
    bad.ok === false && String(bad.error).includes("does not belong"),
  );
}
{
  const bad = validateProductBoundImageUrl("/api/storage/products/products/unassigned/photo.jpg", 42);
  check("validate_rejects_unassigned", bad.ok === false);
}
{
  const bad = validateProductBoundImageUrl("/api/storage/bills/bills/x.pdf", 42);
  check("validate_rejects_wrong_bucket", bad.ok === false);
}
{
  const bad = validateProductBoundImageUrl("https://evil.example/photo.jpg", 42);
  check("validate_rejects_external_url", bad.ok === false);
}

const binding = readFileSync(path.join(root, "artifacts/api-server/src/lib/productImageBinding.ts"), "utf8");
check("binding_exports_validate", binding.includes("export function validateProductBoundImageUrl"));
check("binding_exports_prefix", binding.includes("export function productImagePathPrefix"));

const uploadRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/upload.ts"), "utf8");
check("upload_uses_path_prefix_helper", uploadRoute.includes("productImagePathPrefix"));
check("upload_reads_product_id", uploadRoute.includes("productId") && uploadRoute.includes("products/unassigned"));
check("upload_verifies_product_exists", uploadRoute.includes("Product not found"));

const productsRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/products.ts"), "utf8");
check("attach_uses_validate_bound", productsRoute.includes("validateProductBoundImageUrl"));
check(
  "attach_rejects_unbound_message_path",
  productsRoute.includes("validateProductBoundImageUrl(url, id)"),
);

const uploadLib = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/productImageUpload.ts"), "utf8");
check("client_upload_appends_product_id", uploadLib.includes('formData.append("productId"'));
check("client_upload_options_product_id", uploadLib.includes("productId?: number"));

const salesNew = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
check(
  "sales_upload_passes_product_id",
  /uploadProductImage\([\s\S]*?productId:\s*customProductPhotoProductId/.test(salesNew),
);

const productsNew = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/products/new.tsx"), "utf8");
check("products_new_defers_upload", productsNew.includes("pendingPhotos"));
check(
  "products_new_uploads_after_create_with_id",
  /uploadProductImage\([\s\S]*?productId:\s*product\.id/.test(productsNew),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll product image binding checks passed");
