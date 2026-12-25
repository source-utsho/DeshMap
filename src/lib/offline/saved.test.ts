// A post or a comment that its member has deleted does not stay on the phone (public/sw.js saves the pages).

import { afterEach, expect, it, vi } from 'vitest';
import { forgetSavedWith, PAGES_CACHE } from './saved';

afterEach(() => vi.unstubAllGlobals());

const ORIGIN = 'https://deshmap.invalid';
/** A phone with these pages saved, and what its worker is asked to save. */
function phone(pages: Record<string, string>, at = '/w/C-1') {
  const saved = new Map(Object.entries(pages).map(([path, html]) => [ORIGIN + path, html]));
  const cache = {
    keys: async () => [...saved.keys()].map((url) => ({ url })),
    match: async (key: { url: string }) => (saved.has(key.url) ? new Response(saved.get(key.url)) : undefined),
    delete: async (key: { url: string }) => saved.delete(key.url),
  };
  const asked: unknown[] = [];
  vi.stubGlobal('caches', { has: async (name: string) => name === PAGES_CACHE, open: async () => cache });
  vi.stubGlobal('window', { location: { href: ORIGIN + at, origin: ORIGIN } });
  vi.stubGlobal('navigator', { serviceWorker: { controller: { postMessage: (message: unknown) => asked.push(message) } } });
  return { left: () => [...saved.keys()].map((url) => url.slice(ORIGIN.length)), asked };
}

it('forgets every saved page that shows it, and saves the one on screen again', async () => {
  const { left, asked } = phone({ '/offline': 'x', '/p/AbC_1': '<p>AbC_1</p>', '/w/C-1': '{"id":"AbC_1"}', '/w/C-2': '{"id":"AbC_2"}', '/place/U-166?lang=en': 'AbC_1' });
  await forgetSavedWith('AbC_1');
  expect(left()).toEqual(['/offline', '/w/C-2']);
  expect(asked).toEqual([{ type: 'dm-save-page', url: `${ORIGIN}/w/C-1` }]);
});

it('does without a phone that saves nothing, or refuses', async () => {
  vi.stubGlobal('caches', undefined);
  await expect(forgetSavedWith('x')).resolves.toBeUndefined();
  vi.stubGlobal('caches', { has: () => Promise.reject(new Error('no')) });
  await expect(forgetSavedWith('x')).resolves.toBeUndefined();
});
