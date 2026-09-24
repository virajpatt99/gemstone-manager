/**
 * Focused multilingual item naming + invoice label tests (no DB mutations).
 */
import {
  getItemDisplayName,
  searchItemTypeKeys,
  JEWELLERY_ITEM_TYPES,
} from "../lib/jewellery-items/src/index.ts";
import { amountWordsCore, amountToWordsINR } from "../artifacts/jewelry-shop/src/lib/amount-in-words.ts";

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${msg}`);
  } else {
    failed++;
    console.error(`  ✗ ${msg}`);
  }
}

console.log("=== Item display names ===");
assert(
  getItemDisplayName({ itemTypeKey: "jhumka" }, "en") === "Earring (ઝુમકા)",
  "English: Earring (ઝુમકા)",
);
assert(
  getItemDisplayName({ itemTypeKey: "jhumka" }, "gu") === "ઝુમકા",
  "Gujarati: ઝુમકા",
);
assert(
  getItemDisplayName({ itemTypeKey: "jhumka" }, "hi") === "झुमका",
  "Hindi: झुमका",
);
assert(
  getItemDisplayName(
    { itemTypeKey: "jhumka", transactionName: "જૂની ડિઝાઇનની કાનની બુટી", name: "Earring" },
    "en",
  ) === "જૂની ડિઝાઇનની કાનની બુટી",
  "Custom Gujarati override preserved",
);
assert(
  getItemDisplayName({ name: "Legacy Ring", itemTypeKey: null }, "en") === "Legacy Ring",
  "Legacy product name unchanged",
);
assert(
  getItemDisplayName({ name: "Earring", itemTypeKey: "jhumka", transactionName: "Earring" }, "en")
    === "Earring (ઝુમકા)",
  "Description equal to product name does not block master display",
);

console.log("\n=== Search ===");
const enKeys = searchItemTypeKeys("Earring");
assert(enKeys.includes("jhumka"), 'Search "Earring" finds jhumka');
assert(searchItemTypeKeys("ea").includes("jhumka"), 'Search "ea" finds jhumka');
assert(searchItemTypeKeys("ea").includes("kan_ni_buti"), 'Search "ea" finds stud earring');
assert(searchItemTypeKeys("ઝુમકા").includes("jhumka"), 'Search "ઝુમકા" finds jhumka');
assert(searchItemTypeKeys("झुमका").includes("jhumka"), 'Search "झुमका" finds jhumka');
assert(searchItemTypeKeys("zanzar").includes("jhanjar"), 'Alias search finds jhanjar');

console.log("\n=== Jewellery gender: long_haar ===");
const longHaar = JEWELLERY_ITEM_TYPES.find((i) => i.key === "long_haar");
assert(longHaar?.gu === "લાંબો હાર", "long_haar Gujarati = લાંબો હાર");

console.log("\n=== Master list ===");
assert(JEWELLERY_ITEM_TYPES.length >= 70, "Expanded master list has 70+ items");
assert(
  JEWELLERY_ITEM_TYPES.some((i) => i.key === "jhumka" && i.metals.includes("both")),
  "Jhumka applies to gold and silver",
);

console.log("\n=== Amount in words ===");
assert(
  amountWordsCore(23175, "en") === "Twenty Three Thousand One Hundred Seventy Five",
  "English amount words for 23175",
);
assert(
  amountToWordsINR(23175, "en").includes("Rupees") && amountToWordsINR(23175, "en").includes("Only"),
  "English full amount sentence includes Rupees and Only",
);
const guWords = amountWordsCore(23175, "gu");
assert(guWords.includes("\u0AB9\u0AA1\u0ABE\u0AB0") && guWords.includes("\u0AB8\u0ACB"), "Gujarati amount words for 23175");
const hiWords = amountWordsCore(23175, "hi");
assert(hiWords.includes("\u0939\u091C\u093E\u0930") && hiWords.includes("\u0938\u094C"), "Hindi amount words for 23175");

console.log("\n=== Transaction override (purchase/exchange model) ===");
assert(
  getItemDisplayName({ itemTypeKey: "jhumka", name: "Earring", transactionName: "Earring" }, "gu") === "\u0A9D\u0AC1\u0AAE\u0A95\u0ABE",
  "Gujarati master display when override equals product name",
);
assert(
  getItemDisplayName({ name: "Earring", itemTypeKey: "jhumka" }, "en") === "Earring (\u0A9D\u0AC1\u0AAE\u0A95\u0ABE)",
  "Master product name unchanged when no override",
);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
