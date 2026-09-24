/**
 * Task 5F-6: Harden broad error classification tests.
 * Run: node scripts/test-error-classification.mjs
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const safeErrorsPath = path.join(root, "artifacts", "api-server", "src", "lib", "safeErrors.ts");
const safeErrorsImport = JSON.stringify(pathToFileURL(safeErrorsPath).href);

function runNode(script) {
  return spawnSync(process.execPath, ["--experimental-strip-types", "-e", script], {
    encoding: "utf8",
  });
}

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const classificationTests = `
  import {
    DomainError,
    INTERNAL_SERVER_ERROR,
    resolvePurchaseCreateError,
    resolvePurchasePaymentError,
    resolveSaleCreateError,
    resolveSalePaymentError,
    resolveSaleVoidError,
    resolveExchangeConfirmError,
    resolveUploadClientError,
    looksLikeInfrastructureError,
  } from ${safeErrorsImport};

  function assertResolved(label, resolver, err, expected) {
    const result = resolver(err);
    if (expected === null) {
      if (result !== null) {
        console.error(label + "_UNEXPECTED", JSON.stringify(result));
        process.exit(1);
      }
      return;
    }
    if (!result || result.status !== expected.status || result.error !== expected.error) {
      console.error(label + "_FAIL", JSON.stringify({ result, expected }));
      process.exit(1);
    }
  }

  // A. Known business errors keep intended status codes
  assertResolved(
    "purchase_create_product_not_found",
    resolvePurchaseCreateError,
    new DomainError("PRODUCT_NOT_FOUND", "Product 42 not found"),
    { status: 400, error: "Product 42 not found" },
  );

  assertResolved(
    "purchase_payment_not_found",
    resolvePurchasePaymentError,
    new DomainError("NOT_FOUND"),
    { status: 404, error: "Not found" },
  );

  assertResolved(
    "purchase_payment_overpayment",
    resolvePurchasePaymentError,
    new DomainError("OVERPAYMENT"),
    { status: 400, error: "Payment amount exceeds remaining balance" },
  );

  assertResolved(
    "sale_create_insufficient_stock",
    resolveSaleCreateError,
    new DomainError("INSUFFICIENT_STOCK", "Insufficient stock for Ring (need 2, have 1)"),
    { status: 400, error: "Insufficient stock for Ring (need 2, have 1)" },
  );

  assertResolved(
    "sale_payment_voided",
    resolveSalePaymentError,
    new DomainError("VOIDED"),
    { status: 400, error: "Cannot add payment to a voided sale" },
  );

  assertResolved(
    "sale_void_already_voided",
    resolveSaleVoidError,
    new DomainError("ALREADY_VOIDED"),
    { status: 409, error: "Sale is already voided" },
  );

  assertResolved(
    "sale_void_exchange_exists",
    resolveSaleVoidError,
    new DomainError("EXCHANGE_EXISTS"),
    { status: 409, error: "Cannot void a sale with an associated exchange" },
  );

  assertResolved(
    "exchange_confirm_not_found",
    resolveExchangeConfirmError,
    new DomainError("NOT_FOUND"),
    { status: 404, error: "Not found" },
  );

  assertResolved(
    "exchange_confirm_sale_voided",
    resolveExchangeConfirmError,
    new DomainError("SALE_VOIDED"),
    { status: 409, error: "Cannot confirm exchange for a voided sale" },
  );

  assertResolved(
    "exchange_confirm_invalid_returned",
    resolveExchangeConfirmError,
    new DomainError("INVALID_RETURNED", "Returned quantity exceeds sale quantity"),
    { status: 409, error: "Returned quantity exceeds sale quantity" },
  );

  assertResolved(
    "exchange_confirm_invalid_pricing",
    resolveExchangeConfirmError,
    new DomainError("INVALID_PRICING", "Replacement total mismatch"),
    { status: 400, error: "Replacement total mismatch" },
  );

  assertResolved(
    "exchange_confirm_owner_exception",
    resolveExchangeConfirmError,
    new DomainError("OWNER_EXCEPTION_REQUIRED"),
    { status: 403, error: "Owner approval is required for repeat exchange exception" },
  );

  // Legacy exact-code errors without DomainError still work
  assertResolved(
    "legacy_exact_not_found",
    resolveSalePaymentError,
    new Error("NOT_FOUND"),
    { status: 404, error: "Not found" },
  );

  // B. Infrastructure / ambiguous messages must NOT become business errors
  const infraMsg = "record not found while querying database";
  if (!looksLikeInfrastructureError(infraMsg)) {
    console.error("INFRA_PATTERN_FAIL");
    process.exit(1);
  }

  for (const resolver of [
    resolvePurchaseCreateError,
    resolvePurchasePaymentError,
    resolveSaleCreateError,
    resolveSalePaymentError,
    resolveSaleVoidError,
    resolveExchangeConfirmError,
  ]) {
    assertResolved("infra_" + resolver.name, resolver, new Error(infraMsg), null);
  }

  // Substring-only traps must not classify as business 404
  assertResolved(
    "ambiguous_not_found_substring",
    resolveExchangeConfirmError,
    new Error("relation \\"sales\\" not found in PostgreSQL catalog"),
    null,
  );

  // C. Sanitized upload behavior remains intact
  const uploadInfra = resolveUploadClientError(new Error("Upload failed: Bucket not found in Supabase project xyz"));
  if (uploadInfra.status !== 500 || uploadInfra.error !== "Upload failed") {
    console.error("UPLOAD_SANITIZE_FAIL", JSON.stringify(uploadInfra));
    process.exit(1);
  }

  const uploadValidation = resolveUploadClientError(new Error("File type is not allowed"));
  if (uploadValidation.status !== 400 || uploadValidation.error !== "File type is not allowed") {
    console.error("UPLOAD_VALIDATION_FAIL", JSON.stringify(uploadValidation));
    process.exit(1);
  }

  if (INTERNAL_SERVER_ERROR !== "Internal server error") {
    console.error("INTERNAL_CONSTANT_FAIL");
    process.exit(1);
  }

  console.log("CLASSIFICATION_OK");
`;

{
  const r = runNode(classificationTests);
  const out = `${r.stdout}${r.stderr}`;
  check("business_error_classification", r.status === 0 && out.includes("CLASSIFICATION_OK"), out.trim());
  check("output_no_postgres_url", !out.includes("postgresql://"));
}

if (process.exitCode) {
  console.error("\nFAILED: one or more error classification checks failed");
} else {
  console.log("\nALL_ERROR_CLASSIFICATION_CHECKS_PASS");
}
