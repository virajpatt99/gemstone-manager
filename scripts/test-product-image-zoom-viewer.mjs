/**
 * Smoke test: ProductImageZoomViewer exists and exposes required controls.
 * Run: node scripts/test-product-image-zoom-viewer.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const viewer = path.join(root, "artifacts/jewelry-shop/src/components/ProductImageZoomViewer.tsx");
const detail = path.join(root, "artifacts/jewelry-shop/src/pages/products/detail.tsx");

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const src = fs.readFileSync(viewer, "utf8");
const page = fs.readFileSync(detail, "utf8");

check("viewer_file_exists", fs.existsSync(viewer));
check("pinch_pointers", src.includes("pointers.current") && src.includes("pinchStart"));
check("wheel_zoom", src.includes("onWheel"));
check("pan_when_zoomed", src.includes("panStart") && src.includes("scale > 1"));
check("reset_control", src.includes(">Reset<") || src.includes("Reset"));
check("close_control", src.includes('data-testid="product-image-zoom-close"'));
check("touch_none_prevents_scroll_steal", src.includes("touch-none"));
check("wired_into_product_detail", page.includes("ProductImageZoomViewer") && page.includes("product-image-open-zoom"));
check("card_layout_unchanged_hook", page.includes("object-cover"));

if (!process.exitCode) console.log("\nALL_PRODUCT_ZOOM_CHECKS_PASS");
