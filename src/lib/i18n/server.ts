// Language and theme for the current request. Server only (reads cookies and headers).

import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { translator, type Translator } from './index';
import { parseThemeChoice, THEME_COOKIE, type ThemeChoice } from '../theme';
import { DEFAULT_LANG, LANG_COOKIE, LANG_HEADER, parseLang, type Lang } from './lang';


/** ?lang= on this very request (passed on by the gate) wins over the cookie; Bangla when nothing is chosen. */
export const getLang = cache(async (): Promise<Lang> => {
  const fromUrl = parseLang((await headers()).get(LANG_HEADER));
  if (fromUrl) return fromUrl;
  return parseLang((await cookies()).get(LANG_COOKIE)?.value) ?? DEFAULT_LANG;
});

export async function getT(): Promise<{ lang: Lang; t: Translator }> {
  const lang = await getLang();
  return { lang, t: translator(lang) };
}

/** The visitor's theme choice; 'auto' follows the device (docs/DESIGN.md "Colour"). */
export const getThemeChoice = cache(async (): Promise<ThemeChoice> => {
  return parseThemeChoice((await cookies()).get(THEME_COOKIE)?.value);
});
