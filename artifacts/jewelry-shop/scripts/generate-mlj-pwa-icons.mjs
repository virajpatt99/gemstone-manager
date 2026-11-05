/**
 * Build PWA / favicon PNGs from public/mlj-logo-transparent.png (official MLJ mark).
 * Run: node ./scripts/generate-mlj-pwa-icons.mjs
 */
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
    .png()
    .toFile(path.join(publicDir, outName));

  console.log(`Wrote ${outName} (${size}x${size}, padding ${Math.round(paddingRatio * 100)}%)`);
}

await iconWithPadding(32, 0.06, "favicon-32.png");
await iconWithPadding(192, 0.1, "mlj-pwa-icon-192.png");
await iconWithPadding(512, 0.1, "mlj-pwa-icon-512.png");
/** Extra padding for Android maskable safe zone (~80% diameter) */
await iconWithPadding(512, 0.14, "mlj-pwa-icon-512-maskable.png");

console.log("PWA icon generation complete.");
