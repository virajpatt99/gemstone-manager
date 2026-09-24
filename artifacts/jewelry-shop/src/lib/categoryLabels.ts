import type { Language, Translations } from "./i18n";
import { t } from "./i18n";

const CATEGORY_KEYS: Record<string, keyof Translations> = {
  chains: "catChains",
  earrings: "catEarrings",
  pendants: "catPendants",
  rings: "catRings",
  bangles: "catBangles",
  necklaces: "catNecklaces",
};

export function categoryLabel(category: string, lang: Language): string {
  const key = CATEGORY_KEYS[category];
  return key ? t(lang, key) : category;
}
