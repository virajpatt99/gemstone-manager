/**
 * Idempotent Supabase Storage bucket setup (non-destructive).
 * Run: node scripts/setup-supabase-storage.mjs
 */
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "artifacts", "api-server", "package.json"));
const { createClient } = require("@supabase/supabase-js");

function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i === -1) continue;
    let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    process.env[line.slice(0, i).trim()] = val;
  }
}

const BUCKETS = [
  { name: "bills", maxBytes: 50 * 1024 * 1024, mimes: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
  { name: "products", maxBytes: 15 * 1024 * 1024, mimes: ["image/jpeg", "image/png", "image/webp", "image/gif"] },
  { name: "purchases", maxBytes: 25 * 1024 * 1024, mimes: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
  { name: "staff-documents", maxBytes: 20 * 1024 * 1024, mimes: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
  { name: "avatars", maxBytes: 5 * 1024 * 1024, mimes: ["image/jpeg", "image/png", "image/webp", "image/gif"] },
];

async function main() {
  loadEnv();
  let url = process.env.SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required");
    process.exit(1);
  }
  if (!url.startsWith("http")) url = `https://${url}.supabase.co`;
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data: existing } = await sb.storage.listBuckets();
  const names = new Set((existing ?? []).map((b) => b.name));

  for (const bucket of BUCKETS) {
    if (names.has(bucket.name)) {
      console.log(`OK exists: ${bucket.name}`);
      continue;
    }
    const { error } = await sb.storage.createBucket(bucket.name, {
      public: false,
      fileSizeLimit: bucket.maxBytes,
      allowedMimeTypes: bucket.mimes,
    });
    if (error) {
      console.error(`FAIL create ${bucket.name}:`, error.message);
      process.exit(1);
    }
    console.log(`CREATED: ${bucket.name}`);
  }
  console.log("Storage bucket setup complete.");
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
