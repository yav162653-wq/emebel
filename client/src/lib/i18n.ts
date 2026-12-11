import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "@/locales/en";
import uz from "@/locales/uz";
import ru from "@/locales/ru";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: {
      translation: Record<string, unknown>;
    };
  }
}

const STORAGE_KEY = "space_lang";
const COOKIE_KEY = "space_lang";
const SUPPORTED_LANGUAGES = ["uz", "ru", "en"] as const;
type SupportedLanguage = typeof SUPPORTED_LANGUAGES[number];

function getCookieLocale(): SupportedLanguage | null {
  try {
    const match = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${COOKIE_KEY}=`));
    const value = match?.slice(match.indexOf("=") + 1);
    return SUPPORTED_LANGUAGES.includes(value as SupportedLanguage)
      ? value as SupportedLanguage
      : null;
  } catch {
    return null;
  }
}

function getSavedLang(): SupportedLanguage {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (SUPPORTED_LANGUAGES.includes(saved as SupportedLanguage)) {
      return saved as SupportedLanguage;
    }
  } catch {
    // localStorage is optional (private browsing, restricted storage).
  }

  const cookie = getCookieLocale();
  if (cookie) return cookie;

  const browserLanguage = navigator.language.toLowerCase();
  if (browserLanguage.startsWith("uz")) return "uz";
  if (browserLanguage.startsWith("ru")) return "ru";
  if (browserLanguage.startsWith("en")) return "en";
  return "uz";
}

if (!i18n.isInitialized) {
  const initialLanguage = getSavedLang();
  const resources: Record<SupportedLanguage, { translation: Record<string, unknown> }> = {
    en: { translation: en },
    uz: { translation: uz },
    ru: { translation: ru },
  };
  document.documentElement.lang = initialLanguage;
  i18n.use(initReactI18next).init({
    resources,
    lng: initialLanguage,
    fallbackLng: "uz",
    supportedLngs: [...SUPPORTED_LANGUAGES],
    interpolation: { escapeValue: false },
    missingKeyHandler: (languages, namespace, key) => {
      if (import.meta.env.DEV) {
        console.warn(`[i18n] Missing key "${key}" for "${languages.join(",")}" (${namespace ?? "translation"})`);
      }
    },
  });

  i18n.on("languageChanged", (lng) => {
    document.documentElement.lang = lng;
    try {
      localStorage.setItem(STORAGE_KEY, lng);
    } catch {
      // ignore
    }
    document.cookie = `${COOKIE_KEY}=${lng}; Path=/; Max-Age=31536000; SameSite=Lax`;
  });
}

export default i18n;
