// Language and theme for the current request. Server only (reads cookies and headers).

import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import type { Translator } from './core';
import { DEFAULT_LANG, LANG_COOKIE, LANG_HEADER, parseLang, type Lang } from './lang';
import { translator } from './messages';
import { parseThemeChoice, THEME_COOKIE, type ThemeChoice } from '../theme';

/** ?lang= on this very request (passed on by the gate) wins over the cookie; Bangla when nothing is chosen. */
export const getLang = cache(async (): Promise<Lang> => {
  const fromUrl = parseLang((await headers()).get(LANG_HEADER));
  if (fromUrl) return fromUrl;
  return parseLang((await cookies()).get(LANG_COOKIE)?.value) ?? DEFAULT_LANG;
});

/** The request's language and a translator over the whole catalog. */
export async function getT(): Promise<{ lang: Lang; t: Translator }> {
  const lang = await getLang();
  return { lang, t: translator(lang) };
}

/** The visitor's theme choice; 'auto' follows the device (docs/DESIGN.md "Colour"). */
export const getThemeChoice = cache(async (): Promise<ThemeChoice> => {
  return parseThemeChoice((await cookies()).get(THEME_COOKIE)?.value);
});
