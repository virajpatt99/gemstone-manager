/**
 * Focused item type search + custom name behaviour tests (no DB).
 */
import {
  getItemDisplayName,
  searchItemTypeKeys,
  listItemTypes,
  getJewelleryItemType,
  itemTypeToProductCategory,
  isItemTypeApplicableToMetal,
  JEWELLERY_ITEM_TYPES,
} from "../lib/jewellery-items/src/index.ts";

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

console.log("=== Search: ea ===");
const eaKeys = searchItemTypeKeys("ea");
assert(eaKeys.includes("jhumka"), 'Search "ea" returns Earring (jhumka)');
assert(eaKeys.includes("kan_ni_buti"), 'Search "ea" returns Stud Earring (kan_ni_buti)');

console.log("\n=== Search: multilingual ===");
assert(searchItemTypeKeys("ઝુમકા").includes("jhumka"), 'Gujarati search finds jhumka');
assert(searchItemTypeKeys("झुमका").includes("jhumka"), 'Hindi search finds jhumka');

console.log("\n=== Search: aliases ===");
assert(searchItemTypeKeys("zanzar").includes("jhanjar"), 'Alias "zanzar" finds jhanjar');
assert(searchItemTypeKeys("mangal sutra").includes("mangalsutra"), 'Alias finds mangalsutra');

console.log("\n=== Selection display ===");
assert(
  getItemDisplayName({ itemTypeKey: "jhumka" }, "en") === "Earring (ઝુમકા)",
  "Selecting Earring shows master display name",
);
assert(
  getItemDisplayName({ itemTypeKey: "kan_ni_buti" }, "en") === "Stud Earring (કાનની બુટી)",
  "Selecting Stud Earring shows master display name",
);

console.log("\n=== Custom item name (purchase line) ===");
const customLabel = getItemDisplayName(
  { itemTypeKey: "jhumka", transactionName: "Old diamond earring from customer" },
  "en",
);
assert(
  customLabel === "Old diamond earring from customer",
  "Custom purchase line name preserved over master type",
);
assert(
  getJewelleryItemType("jhumka")?.en === "Earring",
  "Custom name does not modify master item",
);
assert(
  JEWELLERY_ITEM_TYPES.some((i) => i.key === "jhumka" && i.en === "Earring"),
  "Master list unchanged after custom display",
);

console.log("\n=== Metal filter ===");
const goldEa = searchItemTypeKeys("ea", "gold");
assert(goldEa.includes("jhumka"), "Gold filter still finds earrings");
const silverPayal = listItemTypes({ metal: "silver", query: "payal" });
assert(silverPayal.some((i) => i.key === "payal"), "Silver filter finds payal");

console.log("\n=== Category mapping ===");
assert(itemTypeToProductCategory("jhumka") === "earrings", "Earring maps to earrings category");
assert(itemTypeToProductCategory("haar") === "necklaces", "Necklace maps to necklaces category");
assert(itemTypeToProductCategory("pendant_chain") === "chains", "Pendant chain maps to chains");
assert(itemTypeToProductCategory("vinti") === "rings", "Ring maps to rings");
assert(itemTypeToProductCategory("payal") === "bangles", "Payal maps to bangles (anklet)");

console.log("\n=== Metal applicability ===");
assert(isItemTypeApplicableToMetal("jhumka", "gold"), "Jhumka applicable to gold");
assert(isItemTypeApplicableToMetal("jhumka", "silver"), "Jhumka applicable to silver");
assert(!isItemTypeApplicableToMetal("payal", "gold"), "Payal not applicable to gold");
assert(isItemTypeApplicableToMetal("payal", "silver"), "Payal applicable to silver");
const goldOnly = listItemTypes({ metal: "gold", query: "payal" });
assert(!goldOnly.some((i) => i.key === "payal"), "Gold filter hides silver-only payal");

console.log("\n=== Master list growth ===");
assert(JEWELLERY_ITEM_TYPES.length >= 70, "Expanded master list has 70+ items");
assert(
  JEWELLERY_ITEM_TYPES.some((i) => i.key === "chandbali"),
  "New chandbali type added",
);
assert(
  JEWELLERY_ITEM_TYPES.filter((i) => i.key === "jhumka").length === 1,
  "No duplicate jhumka keys",
);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
