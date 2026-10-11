import type { Language } from "@/lib/i18n";

/** BCP-47 tags for Web Speech API (India locales). */
export const SPEECH_LOCALE_BY_LANG: Record<Language, string> = {
  en: "en-IN",
  gu: "gu-IN",
  hi: "hi-IN",
};

export function speechLocaleForLang(lang: Language): string {
  return SPEECH_LOCALE_BY_LANG[lang] ?? "en-IN";
}

/**
 * Locale passed to `SpeechRecognition.lang`.
 *
 * **Auto language ID:** The Web Speech API does not support automatic multilingual
 * detection in Chrome/Edge — one BCP-47 tag per recognition session. There is no
 * reliable built-in “speak any language worldwide” mode without cloud APIs.
 *
 * **Practical approach:** Use Profile → Language (en / gu / hi) as the recognition
 * bias. Change Profile language when staff primarily dictate in another script.
 *
 * **Shop vocabulary:** Chrome’s Web Speech API does not support dynamic phrase hints
 * (SpeechGrammarList is deprecated/ignored). Product names and MLJ codes cannot be
 * biased server-side without a different STT product.
 */
export function resolveSpeechRecognitionLocale(appLang: Language): string {
  return speechLocaleForLang(appLang);
}
