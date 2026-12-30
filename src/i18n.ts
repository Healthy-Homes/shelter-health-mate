import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import enTranslation from './lang/en.json';
import zhTranslation from './lang/zh.json';

/**
 * To add a language: add its file to src/lang and one line here.
 * The language menu, page language and report language all read this list.
 */
export const LANGUAGES = {
  en: { label: 'English', htmlLang: 'en', translation: enTranslation },
  zh: { label: '繁體中文', htmlLang: 'zh-Hant', translation: zhTranslation },
} as const;

export type LanguageCode = keyof typeof LANGUAGES;

/** Maps detected values such as "en-US" or "zh-TW" to a language the app has. */
export const toLanguageCode = (value: string | undefined): LanguageCode => {
  const base = (value ?? 'en').split('-')[0];
  return base in LANGUAGES ? (base as LanguageCode) : 'en';
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: Object.fromEntries(
      Object.entries(LANGUAGES).map(([code, { translation }]) => [code, { translation }])
    ),
    supportedLngs: Object.keys(LANGUAGES),
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    fallbackLng: 'en',
    detection: { order: ['localStorage', 'navigator', 'htmlTag'], caches: ['localStorage'] },
    interpolation: { escapeValue: false }, // React already escapes
    react: { useSuspense: false },
  });

const syncPageLanguage = (language: string) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = LANGUAGES[toLanguageCode(language)].htmlLang;
  }
};
i18n.on('languageChanged', syncPageLanguage);
syncPageLanguage(i18n.language);

export default i18n;
