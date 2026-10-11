import { createContext, useContext, useState, useCallback } from "react";
import { type Language, type translations, resolveLanguage, t as translate } from "@/lib/i18n";

interface LangContextValue {
  lang: Language;
  setLang: (l: Language) => void;
  t: (key: keyof typeof translations.en) => string;
}

const LangContext = createContext<LangContextValue>({
  lang: "en",
  setLang: () => {},
  t: (key) => translate("en", key),
});

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => resolveLanguage(localStorage.getItem("lang")));

  const setLang = (l: Language) => {
    setLangState(l);
    localStorage.setItem("lang", l);
  };

  const t = useCallback(
    (key: keyof typeof translations.en) => translate(lang, key),
    [lang],
  );

  return (
    <LangContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LangContext.Provider>
  );
}

export function useLang() {
  return useContext(LangContext);
}
