/**
 * Build PWA / favicon PNGs from public/mlj-logo-transparent.png (official MLJ mark).
 * Run: node ./scripts/generate-mlj-pwa-icons.mjs
 *
 * Source artwork is wide (~2:1). Icons composite the mark into a square espresso plate
 * so Chrome/Android/iOS/Windows install surfaces get a crisp installed-app icon.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const logoPath = path.join(root, "public", "mlj-logo-transparent.png");
const publicDir = path.join(root, "public");

/** Espresso background aligned with app dark theme */
const BG = { r: 12, g: 10, b: 8, alpha: 1 };

async function iconWithPadding(size, paddingRatio, outName) {
  const padding = Math.round(size * paddingRatio);
  const inner = size - padding * 2;
  const logo = await sharp(logoPath)
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: BG,
    },
  })
    .composite([{ input: logo, gravity: "center" }])
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(path.join(publicDir, outName));

  console.log(`Wrote ${outName} (${size}x${size}, padding ${Math.round(paddingRatio * 100)}%)`);
}

/** Favicon + standard PWA / Apple / Windows install sizes */
await iconWithPadding(32, 0.05, "favicon-32.png");
await iconWithPadding(180, 0.08, "apple-touch-icon.png");
await iconWithPadding(192, 0.08, "mlj-pwa-icon-192.png");
await iconWithPadding(256, 0.08, "mlj-pwa-icon-256.png");
await iconWithPadding(512, 0.08, "mlj-pwa-icon-512.png");
/** Extra padding for Android maskable safe zone (~80% diameter) */
await iconWithPadding(512, 0.16, "mlj-pwa-icon-512-maskable.png");

/** Self-contained SVG favicon (no external image href — browsers often ignore those). */
const faviconPng = readFileSync(path.join(publicDir, "favicon-32.png"));
const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="Mavji Laxman Jewellers">
  <image href="data:image/png;base64,${faviconPng.toString("base64")}" width="32" height="32" preserveAspectRatio="xMidYMid meet"/>
</svg>
`;
writeFileSync(path.join(publicDir, "favicon.svg"), faviconSvg);
console.log("Wrote favicon.svg (embedded PNG)");

console.log("PWA icon generation complete.");
