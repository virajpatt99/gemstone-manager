import {
  validateMetalPurity,
  formatMetalPurityLabel,
  getItemDisplayName,
} from "../lib/jewellery-items/src/index.ts";

let passed = 0;
let failed = 0;

function assert(name: string, cond: boolean) {
  if (cond) {
    passed += 1;
    console.log(`PASS: ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL: ${name}`);
  }
}

// Server-side validation rules
assert("Silver + 22K rejected", !validateMetalPurity("silver", "22K").valid);
assert("Silver + 18K rejected", !validateMetalPurity("silver", "18K").valid);
assert("Gold + 22K accepted", validateMetalPurity("gold", "22K").valid === true);
assert("Silver + 925 accepted", validateMetalPurity("silver", "925").valid === true);
assert("Gold + 925 rejected", !validateMetalPurity("gold", "925").valid);
assert("Silver + 999 accepted", validateMetalPurity("silver", "999").valid === true);
assert("Gold + 916 accepted", validateMetalPurity("gold", "916").valid === true);

// Normalization
assert("Silver 925 legacy normalizes", validateMetalPurity("silver", "Silver 925").normalized === "925");
assert("Gold 22k normalizes", validateMetalPurity("gold", "22k").normalized === "22K");

// Display
assert("Gold display label", formatMetalPurityLabel("gold", "22K") === "Gold • 22K");
assert("Silver display label", formatMetalPurityLabel("silver", "925") === "Silver • 925");
assert("Silver label has no karat suffix", formatMetalPurityLabel("silver", "925") === "Silver • 925");

// Multilingual item display unchanged
assert(
  "EN jhumka display",
  getItemDisplayName({ itemTypeKey: "jhumka", name: "Earring" }, "en") === "Earring (ઝુમકા)",
);
assert("GU jhumka display", getItemDisplayName({ itemTypeKey: "jhumka", name: "Earring" }, "gu") === "ઝુમકા");
assert("HI jhumka display", getItemDisplayName({ itemTypeKey: "jhumka", name: "Earring" }, "hi") === "झुमका");

console.log(`\nUNIT_PRODUCT_PURITY: ${failed === 0 ? "PASS" : "FAIL"} (${passed} passed, ${failed} failed)`);
process.exit(failed === 0 ? 0 : 1);
