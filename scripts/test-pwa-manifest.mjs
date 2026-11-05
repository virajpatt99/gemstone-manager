/**
 * PWA manifest and MLJ icon asset checks.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const shopPublic = path.join(root, "artifacts/jewelry-shop/public");
const indexHtml = readFileSync(path.join(root, "artifacts/jewelry-shop/index.html"), "utf8");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

function isPng(filePath) {
  if (!existsSync(filePath)) return false;
  const buf = readFileSync(filePath);
  return buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

const CACHE_BUST = "20261106a";

const manifestPath = path.join(shopPublic, "manifest.webmanifest");
check("manifest_file_exists", existsSync(manifestPath));

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  check("manifest_valid_json", true);
} catch {
  check("manifest_valid_json", false);
  manifest = null;
}

if (manifest) {
  check("manifest_name", manifest.name === "Mavji Laxman Jewellers");
  check("manifest_start_url", manifest.start_url === "/");
  check("manifest_scope", manifest.scope === "/");
  check("manifest_id", manifest.id === "/");
  check("manifest_display", manifest.display === "standalone");
  check("manifest_icons_count", Array.isArray(manifest.icons) && manifest.icons.length >= 4);

  let hasAny = false;
  let hasMaskable = false;
  for (const icon of manifest.icons ?? []) {
    const rel = icon.src.replace(/^\//, "").split("?")[0];
    const filePath = path.join(shopPublic, rel);
    check(`icon_reachable_${rel}`, existsSync(filePath) && isPng(filePath));
    check(`icon_cache_bust_${rel}`, String(icon.src).includes(`?v=${CACHE_BUST}`));
    if (icon.purpose === "maskable") {
      hasMaskable = true;
      check(`maskable_icon_${rel}`, icon.sizes === "512x512");
    }
    if (icon.purpose === "any") hasAny = true;
  }
  check("manifest_has_purpose_any", hasAny);
  check("manifest_has_purpose_maskable", hasMaskable);
}

const requiredPngs = [
  "favicon-32.png",
  "apple-touch-icon.png",
  "mlj-pwa-icon-192.png",
  "mlj-pwa-icon-256.png",
  "mlj-pwa-icon-512.png",
  "mlj-pwa-icon-512-maskable.png",
];
for (const name of requiredPngs) {
  check(`png_${name}`, isPng(path.join(shopPublic, name)));
}

check("logo_source_exists", existsSync(path.join(shopPublic, "logo.jpeg")));
check("logo_transparent_exists", existsSync(path.join(shopPublic, "mlj-logo-transparent.png")));
check("html_manifest_link", indexHtml.includes(`/manifest.webmanifest?v=${CACHE_BUST}`));
check("html_favicon_png", indexHtml.includes("/favicon-32.png"));
check("html_favicon_cache_bust", indexHtml.includes(`favicon-32.png?v=${CACHE_BUST}`));
check("html_apple_touch", indexHtml.includes('rel="apple-touch-icon"') && indexHtml.includes("apple-touch-icon.png"));
check("html_apple_touch_180", indexHtml.includes('sizes="180x180"'));
check("html_apple_web_app_capable", indexHtml.includes('apple-mobile-web-app-capable'));
check("html_favicon_svg_linked", indexHtml.includes("favicon.svg"));
check("html_no_orange_favicon_only", indexHtml.includes("favicon-32.png"));

const faviconSvg = readFileSync(path.join(shopPublic, "favicon.svg"), "utf8");
check("favicon_svg_self_contained", faviconSvg.includes("data:image/png;base64,"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll PWA manifest checks passed");
