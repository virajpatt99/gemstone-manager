/**
 * Offline tests for shop-local calendar helpers used by attendance.
 */
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mod = await import(
  pathToFileURL(path.join(__dirname, "../artifacts/jewelry-shop/src/lib/shopLocalDate.ts")).href
);

const { addDaysYmd, shopLocalYmd, SHOP_TIMEZONE } = mod;

assert.equal(SHOP_TIMEZONE, "Asia/Kolkata");
assert.match(shopLocalYmd(new Date("2026-10-17T18:30:00.000Z")), /^\d{4}-\d{2}-\d{2}$/);
assert.equal(addDaysYmd("2026-10-17", -1), "2026-10-16");
assert.equal(addDaysYmd("2026-10-17", 1), "2026-10-18");
assert.equal(addDaysYmd("2026-10-01", -1), "2026-09-30");
assert.equal(addDaysYmd("2026-01-31", 1), "2026-02-01");
assert.equal(addDaysYmd("2024-02-28", 1), "2024-02-29"); // leap year

console.log("PASS test-shop-local-date");
