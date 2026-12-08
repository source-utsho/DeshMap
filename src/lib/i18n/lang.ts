// Kept apart from the dictionaries so that src/lib/format can use the type without importing them.

export const LANGS = ['bn', 'en'] as const;
export type Lang = (typeof LANGS)[number];

export const DEFAULT_LANG: Lang = 'bn';
export const LANG_COOKIE = 'lang';
/** Set by the request gate when the URL carries ?lang=, so the very same response is already translated. */
export const LANG_HEADER = 'x-deshmap-lang';

export function isLang(value: unknown): value is Lang {
  return value === 'bn' || value === 'en';
}

/** Anything that is not exactly a supported language is treated as "not chosen". */
export function parseLang(value: string | null | undefined): Lang | null {
  return isLang(value) ? value : null;
}

/** BCP 47 tag for the html lang attribute, the manifest and speech synthesis. */
export function langTag(lang: Lang): string {
  return lang === 'bn' ? 'bn-BD' : 'en-BD';
}
