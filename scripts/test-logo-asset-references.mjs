/**
 * Static checks that active UI/print/PWA surfaces reference the new MLJ logos.
 * Run: node scripts/test-logo-asset-references.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const shop = path.join(root, "artifacts/jewelry-shop");
const results = [];
function check(id, name, ok, detail = "") {
  results.push({ id, name, status: ok ? "PASS" : "FAIL", detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${id}] ${name}${detail ? ` — ${detail}` : ""}`);
}

const pub = path.join(shop, "public");
check("A1", "New normal logo present as logo.jpeg", fs.existsSync(path.join(pub, "logo.jpeg")));
check("A2", "Transparent logo present", fs.existsSync(path.join(pub, "mlj-logo-transparent.png")));
check("A3", "Legacy logo retained for reference", fs.existsSync(path.join(pub, "logo-legacy.jpeg")));
check("A4", "PWA 192 regenerated", fs.existsSync(path.join(pub, "mlj-pwa-icon-192.png")));
check("A5", "favicon-32 regenerated", fs.existsSync(path.join(pub, "favicon-32.png")));

const files = {
  login: "src/pages/login.tsx",
  dashboard: "src/pages/dashboard.tsx",
  sidebar: "src/components/AppSidebar.tsx",
  ambient: "src/components/MljAmbientBackground.tsx",
  myPurchases: "src/pages/my-purchases.tsx",
  invoiceAssets: "src/lib/invoice-back-content.ts",
  faviconSvg: "public/favicon.svg",
  pwaGen: "scripts/generate-mlj-pwa-icons.mjs",
};

for (const [id, rel] of Object.entries(files)) {
  const text = fs.readFileSync(path.join(shop, rel), "utf8");
  const usesNew =
    text.includes("mlj-logo-transparent.png") ||
    (id === "invoiceAssets" && text.includes("MLJ_LOGO_ASSET")) ||
    (id === "pwaGen" && text.includes("mlj-logo-transparent.png"));
  const stillOldImport = /from\s+["']\/logo\.jpeg["']/.test(text);
  check(
    `B-${id}`,
    `${rel} uses new logo asset`,
    usesNew && !stillOldImport,
    stillOldImport ? "still imports /logo.jpeg" : "ok",
  );
}

const inv = fs.readFileSync(path.join(shop, "src/lib/invoice-back-content.ts"), "utf8");
check("C1", "Invoice MLJ_LOGO_ASSET is transparent mark", inv.includes('MLJ_LOGO_ASSET = "mlj-logo-transparent.png"'));
check("C2", "Fabric plate retained as MLJ_LOGO_PLATE_ASSET", inv.includes("MLJ_LOGO_PLATE_ASSET"));

const fav = fs.readFileSync(path.join(shop, "public/favicon.svg"), "utf8");
check("D1", "favicon.svg references transparent logo", fav.includes("mlj-logo-transparent.png"));

const summary = {
  pass: results.filter((r) => r.status === "PASS").length,
  fail: results.filter((r) => r.status === "FAIL").length,
  results,
};
console.log(JSON.stringify(summary, null, 2));
if (summary.fail > 0) process.exit(1);
