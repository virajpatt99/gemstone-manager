import type { Language, Translations } from "./i18n";
import { t } from "./i18n";

const DOC_KEYS: Record<string, keyof Translations> = {
  aadhaar: "docAadhaar",
  pan: "docPan",
  driving_licence: "docDrivingLicence",
  passport: "docPassport",
  other: "docOther",
};

export function docTypeLabel(docType: string, lang: Language): string {
  const key = DOC_KEYS[docType] ?? "docOther";
  return t(lang, key);
}

export const DOC_TYPE_OPTIONS = [
  { key: "aadhaar", icon: "🪪" },
  { key: "pan", icon: "💳" },
  { key: "driving_licence", icon: "🚗" },
  { key: "passport", icon: "📓" },
  { key: "other", icon: "📄" },
] as const;
