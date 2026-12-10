import de from "./locales/de";
import en from "./locales/en";
import es from "./locales/es";
import fr from "./locales/fr";
import ja from "./locales/ja";
import ko from "./locales/ko";
import pt from "./locales/pt";
import tr from "./locales/tr";
import vi from "./locales/vi";
import zh from "./locales/zh";
import {
  SUPPORTED_LOCALES,
  normalizeLocale,
  type LocaleCode,
  type LocaleMeta,
  type TranslationDictionary,
} from "./types";

import {
  localizeGuardReason,
  localizeGuardSummary,
  localizeMoveSectionTitle,
  localizeRiskFlag,
  localizeScoutReason,
  localizeTrafficLightSummary,
  localizeWalletReason,
} from "./findings";

export {
  SUPPORTED_LOCALES,
  normalizeLocale,
  localizeGuardReason,
  localizeGuardSummary,
  localizeMoveSectionTitle,
  localizeRiskFlag,
  localizeScoutReason,
  localizeTrafficLightSummary,
  localizeWalletReason,
};
export type { LocaleCode, LocaleMeta, TranslationDictionary };

export const DICTIONARIES: Record<LocaleCode, TranslationDictionary> = {
  en,
  zh,
  es,
  de,
  ja,
  ko,
  vi,
  pt,
  fr,
  tr,
};

export function getDictionary(locale: LocaleCode): TranslationDictionary {
  return DICTIONARIES[locale] ?? DICTIONARIES.en;
}
