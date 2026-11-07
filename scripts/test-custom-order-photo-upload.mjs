/**
 * Contract: customised-line photo upload (gallery + camera), prepare helpers, Screenshot preview,
 * and sale-number display source. No DB / no production writes.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isAllowedProductImageFile,
  productImageRejectReason,
  PRODUCT_IMAGE_ACCEPT_ATTR,
} from "../artifacts/jewelry-shop/src/lib/productImageAccept.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

check("accept_jpeg", isAllowedProductImageFile({ type: "image/jpeg", name: "a.jpg" }));
check("accept_png", isAllowedProductImageFile({ type: "image/png", name: "a.png" }));
check("accept_webp", isAllowedProductImageFile({ type: "image/webp", name: "a.webp" }));
check("accept_empty_mime_jpg_ext", isAllowedProductImageFile({ type: "", name: "photo.JPG" }));
check("reject_pdf", !isAllowedProductImageFile({ type: "application/pdf", name: "a.pdf" }));
check("reject_svg", !isAllowedProductImageFile({ type: "image/svg+xml", name: "a.svg" }));
check(
  "reject_oversize",
  productImageRejectReason({ type: "image/jpeg", name: "a.jpg", size: 20 * 1024 * 1024 }) != null,
);
check(
  "accept_attr_has_jpeg_png_webp",
  PRODUCT_IMAGE_ACCEPT_ATTR.includes("image/jpeg")
    && PRODUCT_IMAGE_ACCEPT_ATTR.includes("image/png")
    && PRODUCT_IMAGE_ACCEPT_ATTR.includes("image/webp"),
);

const gst = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/gst-invoice.ts"), "utf8");
check("resolve_sale_invoice_helper", gst.includes("export function resolveSaleInvoiceNo"));
check(
  "invoice_no_longer_invents_from_id",
  !gst.includes("MLJ-${String(id).padStart(3, \"0\")}") &&
    !gst.includes("MLJ-${String(id).padStart(3, '0')}"),
);
check("custom_order_sale_link_helper", gst.includes("export function formatCustomOrderSaleLinkLabel"));
check(
  "custom_order_sale_link_uses_stored_or_id",
  gst.includes("return inv ? `#${id} · ${inv}` : `#${id}`"),
);

const salesNew = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
check("sales_gallery_input_no_capture", salesNew.includes("ref={galleryRef}") && salesNew.includes("chooseFromGallery"));
{
  const galleryChunk = salesNew.match(/ref=\{galleryRef\}[\s\S]{0,350}/)?.[0] ?? "";
  check("sales_gallery_chunk_found", galleryChunk.includes("ref={galleryRef}"));
  check("sales_gallery_lacks_capture", !galleryChunk.includes("capture="));
}
check("sales_camera_keeps_capture", salesNew.includes('capture="environment"') && salesNew.includes("ref={cameraRef}"));
check("sales_uses_upload_product_image", salesNew.includes("uploadProductImage("));
check("sales_photo_busy_guard", salesNew.includes("photoUploadBusyRef"));
check("sales_staff_can_upload_custom_photo", salesNew.includes("canUploadCustomProductPhoto"));
check(
  "sales_custom_photo_attaches_to_product",
  salesNew.includes("customProductPhotoProductId}/images"),
);
check("sales_shows_optimizing_phase", salesNew.includes("photoOptimizing"));
check(
  "sales_success_only_after_attach",
  salesNew.includes("customProductPhotoAttached")
    && salesNew.includes("setCustomProductPhotoAttached(true)")
    && /customProductPhotoAttached && !uploadingPhoto/.test(salesNew),
);
check(
  "sales_clears_success_on_failure",
  salesNew.includes("setCustomProductPhotoAttached(false)"),
);

const prepare = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/prepareProductImageUpload.ts"), "utf8");
check("prepare_max_edge", prepare.includes("MAX_EDGE_PX = 1600"));
check("prepare_jpeg_quality", prepare.includes("JPEG_QUALITY = 0.8"));

const uploadLib = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/productImageUpload.ts"), "utf8");
check("upload_posts_to_product_image_route", uploadLib.includes('"/api/upload/image"'));
check("upload_requires_credentials", uploadLib.includes('credentials: "include"'));
check("upload_client_sends_product_id", uploadLib.includes('formData.append("productId"'));

const uploadRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/upload.ts"), "utf8");
check("upload_route_require_staff", uploadRoute.includes('"/upload/image", requireStaff'));
check("upload_route_products_bucket", uploadRoute.includes('getBucketSpec("products")'));
check("upload_route_binds_product_path", uploadRoute.includes("productImagePathPrefix"));

const productsRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/products.ts"), "utf8");
check("attach_image_require_staff", productsRoute.includes('"/products/:id/images", requireStaff'));
check("attach_image_validates_product_exists", productsRoute.includes("Product not found"));
check(
  "attach_image_validates_product_bound_url",
  productsRoute.includes("validateProductBoundImageUrl"),
);
check("attach_image_rejects_invalid_id", productsRoute.includes("Invalid product ID"));

const binding = readFileSync(path.join(root, "artifacts/api-server/src/lib/productImageBinding.ts"), "utf8");
check(
  "binding_rejects_foreign_and_requires_storage",
  binding.includes("Image does not belong to this product")
    && binding.includes("Image URL must be an uploaded product storage object")
    && binding.includes("parseApiStorageUrl")
    && binding.includes("STORAGE_BUCKETS.products"),
);

const storageServe = readFileSync(path.join(root, "artifacts/api-server/src/routes/storage-serve.ts"), "utf8");
check("storage_serve_auth_required", storageServe.includes("Not authenticated") && storageServe.includes("canAccessBucket"));
check("storage_serve_products_staff_only", storageServe.includes("STORAGE_BUCKETS.products") && storageServe.includes('user.role === "worker"'));
check("storage_buckets_created_private", readFileSync(path.join(root, "artifacts/api-server/src/lib/storageService.ts"), "utf8").includes("public: false"));

const detail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/detail.tsx"), "utf8");
check("detail_loads_product_images", detail.includes("/api/products/"));
check(
  "detail_design_reference_label",
  detail.includes("customOrderDesignReference") && detail.includes("custom-order-screenshot"),
);
check("detail_photo_lightbox", detail.includes("custom-order-photo-lightbox"));
check("detail_hides_empty_photo_section", !detail.includes("customOrderNoPhoto"));
check("detail_sale_fallback_for_images", detail.includes("/api/sales/") && detail.includes("order?.saleId"));
check(
  "detail_sale_fallback_only_bill_only_or_custom_order",
  detail.includes("loadCustomisedProductImages")
    && detail.includes('o === "bill_only" || o === "custom_order"'),
);
check("detail_sale_label_helper", detail.includes("formatCustomOrderSaleLinkLabel"));

const fulfilment = readFileSync(
  path.join(root, "artifacts/jewelry-shop/src/lib/customOrderFulfilment.ts"),
  "utf8",
);
check(
  "fulfil_patches_product_id",
  fulfilment.includes("await deps.patchOrder(fulfilmentOrderId, { productId })"),
);

const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
check(
  "sale_fulfil_per_order_product_bind",
  salesRoute.includes("resolveCustomOrderFulfilmentMappings")
    && salesRoute.includes("productIdByCustomOrder")
    && salesRoute.includes("for (const { orderId: parsedCustomOrderId, productId: bindProductId } of fulfilmentMappings)"),
);
check(
  "sale_fulfil_requires_mapped_product",
  salesRoute.includes("product_id = COALESCE(product_id, ${bindProductId})")
    && salesRoute.includes("Sale item product does not match the custom order product")
    && !/linkedProductId = Number\(lineItems\[0\]/.test(salesRoute),
);

const invSummary = readFileSync(path.join(root, "artifacts/api-server/src/lib/inventoryReports.ts"), "utf8");
check(
  "inventory_summary_excludes_bill_only",
  /products_in_stock[\s\S]*origin_type NOT IN \('bill_only', 'custom_order'\)/.test(invSummary),
);

const indexPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/index.tsx"), "utf8");
check("index_sale_label_helper", indexPage.includes("formatCustomOrderSaleLinkLabel"));

const i18n = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/i18n.ts"), "utf8");
check(
  "i18n_gallery_camera_screenshot",
  i18n.includes("chooseFromGallery:") && i18n.includes("takePhoto:") && i18n.includes("customOrderScreenshot:"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll custom-order photo upload checks passed");
