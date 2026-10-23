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

console.log("\n=== New shop item types ===");
const addedItemTypes = [
  ["needle_thread_earring", "Needle and Thread Earrings", "સોય દોરાની બુટ્ટી", "सुई धागे की बूटी", "earrings"],
  ["sarnami_pendant", "Sarnami Pendant", "સરનામી પેન્ડન્ટ", "सरनामी पेंडेंट", "pendants"],
  ["rudraksha_mala", "Rudraksha Mala", "રૂદ્રાક્ષ માળા", "रुद्राक्ष माला", "necklaces"],
  ["rudraksha_bracelet", "Rudraksha Bracelet", "રૂદ્રાક્ષ બ્રેસલેટ", "रुद्राक्ष ब्रेसलेट", "bangles"],
  ["rudraksha_pendant", "Rudraksha Pendant", "રૂદ્રાક્ષ પેન્ડન્ટ", "रुद्राक्ष पेंडेंट", "pendants"],
  ["ad_earring", "A.D. Earring", "અમેરિકન ડાયમંડ બુટ્ટી", "अमेरिकन डायमंड बूटी", "earrings"],
  ["hexagon_pendant", "Hexagon Pendant", "લટકણ પેન્ડન્ટ", "षट्कोण पेंडेंट", "pendants"],
  ["hexagon_earring", "Hexagon Earring", "લટકણ બુટ્ટી", "षट्कोण बूटी", "earrings"],
  ["rudraksha_om_pendant", "Rudraksha Om Pendant", "રૂદ્રાક્ષ ઓમ પેન્ડન્ટ", "रुद्राक्ष ॐ पेंडेंट", "pendants"],
  ["chevron_gold_bali", "Chevron Gold Bali", "ગોલ્ડ બાલી", "शेवरॉन गोल्ड बाली", "earrings"],
  ["floral_jhumka", "Floral Jhumka Earring", "ફ્લોરલ ઝુમખા બુટ્ટી", "फ्लोरल झुमका", "earrings"],
  ["circular_ad_stud", "Circular A.D. Stud", "સર્ક્યુલર એ.ડી. ટોપ્સ", "सर्कुलर ए.डी. टॉप्स", "earrings"],
  ["hollow_heart_italy_stud", "Hollow Heart Italy Stud", "હોલો હાર્ટ ઇટલી ટોપ્સ", "होलो हार्ट इटली टॉप्स", "earrings"],
  ["javla_madediya", "Javla Madediya", "જવલા મડેડિયા", "जवला मडेडिया", "earrings"],
];
assert(addedItemTypes.length === 14, "Fourteen new item types are defined");
assert(
  !JEWELLERY_ITEM_TYPES.some((row) => row.key === "diamond_earring" || row.en === "Diamond Earring"),
  "Diamond Earring stays removed from the item type list",
);
for (const [key, en, gu, hi, category] of addedItemTypes) {
  const item = getJewelleryItemType(key);
  assert(JEWELLERY_ITEM_TYPES.filter((row) => row.key === key).length === 1, `${key} is stored once`);
  assert(item?.en === en, `${key} keeps the English name`);
  assert(item?.gu === gu, `${key} keeps the Gujarati name`);
  assert(item?.hi === hi, `${key} has the Hindi name`);
  assert(listItemTypes().some((row) => row.key === key), `${key} is in the item type list`);
  assert(getItemDisplayName({ itemTypeKey: key }, "en") === `${en} (${gu})`, `${key} English display keeps the English name`);
  assert(getItemDisplayName({ itemTypeKey: key }, "gu") === gu, `${key} Gujarati display`);
  assert(getItemDisplayName({ itemTypeKey: key }, "hi") === hi, `${key} Hindi display`);
  assert(searchItemTypeKeys(en).includes(key), `${key} is found by its English name`);
  assert(searchItemTypeKeys(gu).includes(key), `${key} is found by its Gujarati name`);
  assert(searchItemTypeKeys(hi).includes(key), `${key} is found by its Hindi name`);
  assert(itemTypeToProductCategory(key) === category, `${key} maps to ${category}`);
  assert(getJewelleryItemType(key)?.key === key, `${key} identifier is unchanged by display`);
}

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
