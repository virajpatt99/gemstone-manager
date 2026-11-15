/**
 * Unit tests: blank payment amount must not coerce to 0.
 * Run: node --experimental-strip-types scripts/test-payment-amount-required.mjs
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiHelper = pathToFileURL(
  path.join(root, "artifacts", "api-server", "src", "lib", "paymentAmount.ts"),
).href;
const feHelper = pathToFileURL(
  path.join(root, "artifacts", "jewelry-shop", "src", "lib", "paymentAmountInput.ts"),
).href;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const script = `
  import { parseRequiredAdvancePaid } from ${JSON.stringify(apiHelper)};
  import { parsePaymentAmountInput, isPaymentAmountProvided } from ${JSON.stringify(feHelper)};

  const blank = parseRequiredAdvancePaid("");
  if (blank.ok || !String(blank.error).includes("required")) {
    console.error("API_BLANK_FAIL", blank);
    process.exit(1);
  }
  const missing = parseRequiredAdvancePaid(undefined);
  if (missing.ok) { console.error("API_MISSING_FAIL"); process.exit(1); }
  const zero = parseRequiredAdvancePaid(0);
  if (!zero.ok || zero.value !== 0) { console.error("API_ZERO_FAIL", zero); process.exit(1); }
  const zeroStr = parseRequiredAdvancePaid("0");
  if (!zeroStr.ok || zeroStr.value !== 0) { console.error("API_ZERO_STR_FAIL", zeroStr); process.exit(1); }
  const neg = parseRequiredAdvancePaid(-1);
  if (neg.ok) { console.error("API_NEG_FAIL"); process.exit(1); }
  const full = parseRequiredAdvancePaid("1500.50");
  if (!full.ok || full.value !== 1500.5) { console.error("API_FULL_FAIL", full); process.exit(1); }

  if (isPaymentAmountProvided("")) { console.error("FE_BLANK_PROVIDED"); process.exit(1); }
  const feBlank = parsePaymentAmountInput("");
  if (feBlank.ok || feBlank.error !== "required") { console.error("FE_BLANK", feBlank); process.exit(1); }
  const feZero = parsePaymentAmountInput("0");
  if (!feZero.ok || feZero.value !== 0) { console.error("FE_ZERO", feZero); process.exit(1); }
  console.log("PAYMENT_AMOUNT_OK");
`;

const r = spawnSync(process.execPath, ["--experimental-strip-types", "-e", script], {
  encoding: "utf8",
  cwd: root,
});
check("payment_amount_helpers", r.status === 0 && String(r.stdout).includes("PAYMENT_AMOUNT_OK"), (r.stderr || r.stdout || "").trim());
if (process.exitCode) {
  console.error("\nFAILED");
} else {
  console.log("\nALL_PAYMENT_AMOUNT_CHECKS_PASS");
}
