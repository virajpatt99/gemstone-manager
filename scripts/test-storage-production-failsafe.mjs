/**
 * Verifies production uploads fail when Supabase Storage is not configured.
 */
function assertStorageAvailableForUpload(env) {
  if (env.STORAGE_MOCK === "1") return;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) return;
  if (env.NODE_ENV === "production") {
    throw new Error("Supabase Storage is not configured. Uploads are unavailable in production.");
  }
}

const env = { NODE_ENV: "production", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", STORAGE_MOCK: "" };
try {
  assertStorageAvailableForUpload(env);
  console.error("FAIL: expected production guard to throw");
  process.exit(1);
} catch (err) {
  if (String(err.message).includes("Supabase Storage is not configured")) {
    console.log("PASS: production upload blocked without Supabase config");
    process.exit(0);
  }
  console.error("FAIL: unexpected error", err.message);
  process.exit(1);
}
