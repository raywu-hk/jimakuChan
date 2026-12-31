export const TINYTRANSLATE_LANGUAGES = [
  "ar",
  "de",
  "el",
  "en",
  "es",
  "fr",
  "hi",
  "id",
  "it",
  "ja",
  "ko",
  "nl",
  "pl",
  "pt",
  "ru",
  "so",
  "sv",
  "th",
  "tr",
  "uk",
  "vi",
  "yue",
  "zh",
] as const;

export type TinyTranslateLanguage = (typeof TINYTRANSLATE_LANGUAGES)[number];

export function normalizeTinyTranslateLanguage(code: string): TinyTranslateLanguage | null {
  const base = code.trim().toLowerCase().split("-")[0];
  return TINYTRANSLATE_LANGUAGES.find((language) => language === base) ?? null;
}

export function normalizeTinyTranslatePair(
  source: string,
  target: string,
): { sourceLanguage: TinyTranslateLanguage; targetLanguage: TinyTranslateLanguage } | null {
  const sourceLanguage = normalizeTinyTranslateLanguage(source);
  const targetLanguage = normalizeTinyTranslateLanguage(target);
  return sourceLanguage && targetLanguage ? { sourceLanguage, targetLanguage } : null;
}
