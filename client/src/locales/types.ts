import type en from "./en/index";

export type LocaleTranslations = typeof en;
export type SupportedLanguage = "en" | "ru" | "uz";

type TranslationLeaf = string | readonly string[];
export type TranslationKey = LocaleTranslations extends infer T
  ? T extends object
    ? {
        [K in keyof T & string]:
          T[K] extends TranslationLeaf
            ? K
            : `${K}.${TranslationKeyFromValue<T[K]>}`
      }[keyof T & string]
    : never
  : never;

type TranslationKeyFromValue<T> =
  T extends object
    ? {
        [K in keyof T & string]:
          T[K] extends TranslationLeaf
            ? K
            : `${K}.${TranslationKeyFromValue<T[K]>}`
      }[keyof T & string]
    : never;
