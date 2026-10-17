/**
 * Contract: PaymentInput.paymentMethod is required with the allowed sale tender enum.
 * Pure OpenAPI + generated-type + server-source checks (no DB).
 *
 *   node scripts/test-sale-payment-method-contract.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeSalePaymentMethod, SALE_PAYMENT_METHODS } from "../artifacts/api-server/src/lib/salePaymentMethods.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const ALLOWED = ["cash", "upi", "bank_transfer", "card", "mixed"];

const openapi = readFileSync(path.join(root, "lib/api-spec/openapi.yaml"), "utf8");
const clientSchemas = readFileSync(
  path.join(root, "lib/api-client-react/src/generated/api.schemas.ts"),
  "utf8",
);
const zodPaymentInput = readFileSync(
  path.join(root, "lib/api-zod/src/generated/types/paymentInput.ts"),
  "utf8",
);
const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const detailUi = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/detail.tsx"), "utf8");

check(
  "openapi_payment_input_required_includes_payment_method",
  /PaymentInput:\s*\n\s*type: object\s*\n\s*required: \[amount, paymentDate, paymentMethod\]/.test(openapi),
);
check(
  "openapi_sale_payment_method_enum_exact",
  /SalePaymentMethod:\s*\n\s*type: string\s*\n\s*enum: \[cash, upi, bank_transfer, card, mixed\]/.test(openapi),
);
check(
  "openapi_payment_input_refs_sale_payment_method",
  /PaymentInput:[\s\S]*?paymentMethod:\s*\n\s*\$ref: "#\/components\/schemas\/SalePaymentMethod"/.test(openapi),
);

check(
  "generated_client_payment_input_requires_payment_method",
  /export interface PaymentInput \{[\s\S]*?paymentMethod: SalePaymentMethod;/.test(clientSchemas),
);
check(
  "generated_client_sale_payment_method_const",
  ALLOWED.every((m) => clientSchemas.includes(`${m}: '${m}'`)),
);
check(
  "generated_zod_payment_input_requires_payment_method",
  zodPaymentInput.includes("paymentMethod: SalePaymentMethod"),
);

check("server_allowed_methods_match_contract", SALE_PAYMENT_METHODS.join(",") === ALLOWED.join(","));
check("server_rejects_missing", normalizeSalePaymentMethod(undefined) === null);
check("server_rejects_empty", normalizeSalePaymentMethod("") === null);
check("server_rejects_cheque", normalizeSalePaymentMethod("cheque") === null);
check("server_accepts_cash", normalizeSalePaymentMethod("cash") === "cash");
check("server_accepts_mixed", normalizeSalePaymentMethod("mixed") === "mixed");

check(
  "server_post_payments_requires_method_message",
  salesRoute.includes("paymentMethod is required (cash, upi, bank_transfer, card, or mixed)"),
);
check(
  "server_sale_create_uses_resolved_payment_method",
  salesRoute.includes("resolvedPaymentMethod") &&
    salesRoute.includes("paymentMethodProvided") &&
    /paymentMethod:\s*resolvedPaymentMethod/.test(salesRoute),
);
check(
  "ui_sends_payment_method_without_cast",
  detailUi.includes("paymentMethod,") &&
    !detailUi.includes("as { amount: number; paymentDate: string; notes?: string; paymentMethod: string }"),
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll sale payment method contract checks passed");
