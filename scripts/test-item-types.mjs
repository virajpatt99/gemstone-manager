/**
 * Focused item type search + custom name behaviour tests (no DB).
 */
import { readFileSync } from "node:fs";
import {
  getItemDisplayName,
  searchItemTypeKeys,
  listItemTypes,
  getJewelleryItemType,
  itemTypeIconKey,
  itemTypeToProductCategory,
  isItemTypeApplicableToMetal,
  isProductCategory,
  PRODUCT_CATEGORY_KEYS,
  resolveProductDisplayPrefix,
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
const keys = JEWELLERY_ITEM_TYPES.map((item) => item.key);
assert(new Set(keys).size === keys.length, "item type keys are unique");

console.log("\n=== Added catalogue types ===");
const catalogueTypes = [
  ["pendant_set", "Pendant Set", "પેન્ડન્ટ સેટ", "पेंडेंट सेट", "pendants"],
  ["necklace_set", "Necklace Set", "હાર સેટ", "हार सेट", "necklaces"],
  ["earring_set", "Earring Set", "ઝુમકા સેટ", "झुमका सेट", "earrings"],
  ["bridal_set", "Bridal Set", "લગ્ન સેટ", "ब्राइडल सेट", "necklaces"],
  ["kundan_set", "Kundan Set", "કુંદન સેટ", "कुंदन सेट", "necklaces"],
  ["polki_jewellery", "Polki Jewellery", "પોલ્કી દાગીના", "पोल्की आभूषण", "pendants"],
  ["temple_jewellery", "Temple Jewellery", "ટેમ્પલ જ્વેલરી", "टेम्पल ज्वेलरी", "pendants"],
  ["meenakari_jewellery", "Meenakari Jewellery", "મીનાકારી", "मीनाकारी आभूषण", "pendants"],
  ["jadau_jewellery", "Jadau Jewellery", "જડાઉ દાગીના", "जड़ाऊ आभूषण", "pendants"],
  ["antique_jewellery", "Antique Jewellery", "એન્ટિક દાગીના", "एंटीक आभूषण", "pendants"],
  ["navratna_set", "Navratna Set", "નવરત્ન સેટ", "नवरत्न सेट", "necklaces"],
  ["beaded_bracelet", "Beaded Bracelet", "મણકાનું બ્રેસલેટ", "मनके का ब्रेसलेट", "bangles"],
  ["brooch", "Brooch", "બ્રોચ", "ब्रोच", "pendants"],
  ["cufflinks", "Cufflinks", "કફલિંક", "कफलिंक", "pendants"],
  ["tie_pin", "Tie Pin", "ટાઈ પિન", "टाई पिन", "pendants"],
  ["other_jewellery", "Other Jewellery", "અન્ય દાગીના", "अन्य आभूषण", "pendants"],
];
for (const [key, en, gu, hi, category] of catalogueTypes) {
  const item = getJewelleryItemType(key);
  assert(item?.en === en && item?.gu === gu && item?.hi === hi, `${key} has English, Gujarati, and Hindi names`);
  assert(searchItemTypeKeys(en).includes(key), `${key} is found in English`);
  assert(searchItemTypeKeys(gu).includes(key), `${key} is found in Gujarati`);
  assert(searchItemTypeKeys(hi).includes(key), `${key} is found in Hindi`);
  assert(itemTypeToProductCategory(key) === category, `${key} uses the existing product category ${category}`);
  assert(getJewelleryItemType("jhumka")?.key === "jhumka", "existing earring key stays jhumka");
}
assert(getJewelleryItemType("kundan_earring")?.en === "Kundan Earring", "kundan earrings stay separate from the kundan set");
assert(getJewelleryItemType("navratna_ring")?.en === "Navratna Ring", "navratna rings stay separate from the navratna set");
assert(getJewelleryItemType("vinti")?.en === "Finger Ring", "the existing finger ring key is unchanged");
assert(getJewelleryItemType("kamarbandh")?.metals.includes("both"), "kamarbandh can be used for gold and silver");
assert(itemTypeIconKey("jhumka") === "gem", "earrings use the gem icon");
assert(itemTypeIconKey("haar") === "link", "necklaces use the link icon");
assert(itemTypeIconKey("vinti") === "circle", "rings use the circle icon");
assert(itemTypeIconKey("bridal_set") === "sparkles", "bridal sets use the sparkles icon");
assert(itemTypeIconKey("pendant") === "hexagon", "pendants use the hexagon icon");
assert(itemTypeIconKey("not-a-real-type") === "gem", "unknown categories fall back to the gem icon");
assert(itemTypeIconKey("brooch") === "package", "other jewellery uses the package icon");
const picker = readFileSync(new URL("../artifacts/jewelry-shop/src/components/ItemTypePicker.tsx", import.meta.url), "utf8");
assert(picker.includes("ItemTypeIcon"), "the item type selector renders an icon beside each name");

const practicalCategories = [
  "lucky", "bracelet", "mala", "pendants", "tops", "earrings", "necklaces", "chains",
  "mangalsutra", "rings", "bali", "jhumka", "kada", "bangles", "payal", "toe_ring",
  "rudraksha", "anklet", "brooch", "other_jewellery",
];
assert(practicalCategories.every((key) => PRODUCT_CATEGORY_KEYS.includes(key)), "practical shop categories are stored category keys");
assert(practicalCategories.every((key) => isProductCategory(key)), "each practical category is accepted");
assert(!isProductCategory("Rudraksha Bracelet"), "an item type name is not a category key");
assert(itemTypeToProductCategory("rudraksha_bracelet") === "bangles", "Rudraksha Bracelet stays an item type mapped to the coarse bangle category");
assert(itemTypeToProductCategory("tops") === "earrings", "Ear Tops stays an item type and is not the Tops category");
assert(resolveProductDisplayPrefix({ legacyCategory: "rings", metalType: "gold" }) === "GR", "existing ring category codes stay GR");
assert(resolveProductDisplayPrefix({ legacyCategory: "bracelet", metalType: "gold" }) === "GB", "bracelet uses the existing bangle display prefix");
assert(resolveProductDisplayPrefix({ legacyCategory: "lucky", metalType: "gold" }) === "GX", "lucky uses the other display prefix");
const schema = readFileSync(new URL("../lib/db/src/schema/products.ts", import.meta.url), "utf8");
const startup = readFileSync(new URL("../artifacts/api-server/src/lib/startupSchema.ts", import.meta.url), "utf8");
const labels = readFileSync(new URL("../artifacts/jewelry-shop/src/lib/categoryLabels.ts", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../artifacts/jewelry-shop/src/lib/i18n.ts", import.meta.url), "utf8");
const categoryPicker = readFileSync(new URL("../artifacts/jewelry-shop/src/components/ProductCategoryPicker.tsx", import.meta.url), "utf8");
const categoryOptions = readFileSync(new URL("../artifacts/jewelry-shop/src/lib/productCategoryOptions.ts", import.meta.url), "utf8");
for (const key of practicalCategories) {
  assert(schema.includes(`"${key}"`), `${key} is in the product category enum`);
  assert(labels.includes(`${key}:`), `${key} has a category label`);
  assert(categoryOptions.includes(`"${key}"`), `${key} is in the category selector`);
}
assert(startup.includes("ADD VALUE 'lucky'") && startup.includes("ADD VALUE 'other_jewellery'"), "new categories are added without rewriting existing enum values");
assert(!/[\u{1F300}-\u{1FAFF}]/u.test(categoryPicker + categoryOptions), "category icons are not emoji");
assert(categoryPicker.includes("categoryLabel") && categoryPicker.includes("aria-pressed"), "category selection uses stored keys and a highlighted state");
const editPage = readFileSync(new URL("../artifacts/jewelry-shop/src/pages/products/detail.tsx", import.meta.url), "utf8");
assert(editPage.includes("ProductCategoryPicker"), "edit product uses the shared category picker");
assert(editPage.includes("category: editForm.category"), "edit product saves the selected category key");
assert(editPage.includes("isProductCategory"), "edit product accepts only stored category keys");
assert(i18n.includes('catLucky: "Lucky"') && i18n.includes('catLucky: "લકી"') && i18n.includes('catLucky: "लकी"'), "Lucky has English, Gujarati, and Hindi labels");
assert(i18n.includes('catTops: "Tops"') && i18n.includes('catTops: "ટોપ્સ"') && i18n.includes('catTops: "टॉप्स"'), "Tops has English, Gujarati, and Hindi labels");
assert(i18n.includes('catMala: "Mala"') && i18n.includes('catBracelet: "Bracelet"'), "Mala and Bracelet have English labels");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
