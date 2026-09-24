/**
 * Task 5F-3: API error response sanitization tests.
 * Run: node scripts/test-error-sanitization.mjs
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const safeErrorsPath = path.join(root, "artifacts", "api-server", "src", "lib", "safeErrors.ts");
const safeErrorsImport = JSON.stringify(pathToFileURL(safeErrorsPath).href);

const SECRET_FRAGMENT = "super-secret-service-role-key-abc123";
const SQL_FRAGMENT = "relation \"customers\" does not exist at postgres://user:pass@host/db";

function runNode(script, env = {}) {
  return spawnSync(process.execPath, ["--experimental-strip-types", "-e", script], {
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const helperTests = `
  import {
    resolveUploadClientError,
    looksLikeInfrastructureError,
    matchPurchaseCreateBusinessError,
    matchSaleCreateBusinessError,
    matchExchangeConfirmBusinessError,
  } from ${safeErrorsImport};

  const infra = "Failed query: SELECT 1 params: connect ECONNREFUSED postgresql://user:pass@127.0.0.1/db";
  if (!looksLikeInfrastructureError(infra)) {
    console.error("INFRA_DETECT_FAIL");
    process.exit(1);
  }

  const uploadInfra = resolveUploadClientError(new Error("Upload failed: Bucket not found in Supabase project xyz"));
  if (uploadInfra.error !== "Upload failed" || uploadInfra.status !== 500) {
    console.error("UPLOAD_INFRA_FAIL", JSON.stringify(uploadInfra));
    process.exit(1);
  }

  const uploadValidation = resolveUploadClientError(new Error("File type is not allowed"));
  if (uploadValidation.error !== "File type is not allowed" || uploadValidation.status !== 400) {
    console.error("UPLOAD_VALIDATION_FAIL", JSON.stringify(uploadValidation));
    process.exit(1);
  }

  const purchaseBusiness = matchPurchaseCreateBusinessError(new Error('Product 42 not found'));
  if (purchaseBusiness !== 'Product 42 not found') {
    console.error("PURCHASE_BUSINESS_FAIL");
    process.exit(1);
  }

  const purchaseInfra = matchPurchaseCreateBusinessError(new Error('relation "products" not found in PostgreSQL'));
  if (purchaseInfra !== null) {
    console.error("PURCHASE_INFRA_LEAK");
    process.exit(1);
  }

  const saleBusiness = matchSaleCreateBusinessError(new Error('Insufficient stock for Ring (need 2, have 1)'));
  if (!saleBusiness) {
    console.error("SALE_BUSINESS_FAIL");
    process.exit(1);
  }

  const exchangeBusiness = matchExchangeConfirmBusinessError(new Error('Replacement product 9 not found'));
  if (!exchangeBusiness) {
    console.error("EXCHANGE_BUSINESS_FAIL");
    process.exit(1);
  }

  const exchangeInfra = matchExchangeConfirmBusinessError(new Error('function pg_catalog.xyz not found'));
  if (exchangeInfra !== null) {
    console.error("EXCHANGE_INFRA_LEAK");
    process.exit(1);
  }

  console.log("HELPER_OK");
`;

{
  const r = runNode(helperTests);
  const out = `${r.stdout}${r.stderr}`;
  check("helper_sanitization_cases", r.status === 0 && out.includes("HELPER_OK"), out.trim());
  check("helper_output_no_secret", !out.includes(SECRET_FRAGMENT));
  check("helper_output_no_sql", !out.includes("postgresql://"));
}

const storageServiceTests = `
  import { resolveUploadClientError } from ${safeErrorsImport};

  const wrapped = resolveUploadClientError(new Error("Upload failed"));
  if (wrapped.error !== "Upload failed") {
    console.error("STORAGE_WRAP_FAIL", JSON.stringify(wrapped));
    process.exit(1);
  }

  const secretErr = resolveUploadClientError(new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set"));
  if (secretErr.error.includes("SERVICE_ROLE") || secretErr.error.includes("SUPABASE_URL")) {
    console.error("SECRET_LEAK", secretErr.error);
    process.exit(1);
  }

  console.log("STORAGE_OK");
`;

{
  const r = runNode(storageServiceTests);
  const out = `${r.stdout}${r.stderr}`;
  check("storage_wrapped_errors_sanitized", r.status === 0 && out.includes("STORAGE_OK"), out.trim());
  check("storage_output_no_secret", !out.includes("SERVICE_ROLE_KEY"));
}

if (process.exitCode) {
  console.error("\nFAILED: one or more checks failed");
} else {
  console.log("\nALL_ERROR_SANITIZATION_CHECKS_PASS");
}
