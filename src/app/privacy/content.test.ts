import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LegalSection } from '@/components/legal/LegalDoc';
import { cookiesListed } from '@/lib/legal/facts';
import { legalParts } from '@/lib/legal/text';
import { termsContent } from '../terms/content';
import { privacyContent } from './content';

// Both legal pages, in both languages: the same parts in the same order, English with no Bangla in
// it, every link to a page that exists, and a row of words for every cookie the site sets.
const BANGLA = /[ঀ-৿]/;
const texts = (sections: LegalSection[]) => sections.flatMap((s) => [s.title, ...s.body.flatMap((b) => (typeof b === 'string' ? [b] : 'list' in b ? b.list : []))]);
const pages = { privacy: privacyContent, terms: termsContent };

describe.each(Object.entries(pages))('/%s words', (_, content) => {
  const bn = content('bn');
  const en = content('en');

  it('has the same parts in both languages', () => {
    expect(bn.sections.map((s) => s.id)).toEqual(en.sections.map((s) => s.id));
    bn.sections.forEach((s, i) => expect(s.body.length).toBe(en.sections[i].body.length));
  });

  it('keeps English free of Bangla, and Bangla in Bangla digits', () => {
    for (const line of [en.lead, en.checked, ...texts(en.sections)]) expect(line).not.toMatch(BANGLA);
    expect(bn.checked).not.toMatch(/[0-9]/);
    for (const line of texts(bn.sections)) expect(line, line).not.toMatch(/এখনও|ম্যাপ(?<!দেশম্যাপ)/u);
  });

  it('links only to pages that exist', () => {
    const hrefs = [...texts(bn.sections), ...texts(en.sections)].flatMap((line) => legalParts(line).flatMap((p) => (p.kind === 'link' ? [p.href] : [])));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of new Set(hrefs)) {
      const path = href.split('#')[0];
      expect(existsSync(new URL(`../${path.slice(1)}/page.tsx`, import.meta.url)), href).toBe(true);
    }
  });
});

describe('/privacy cookies', () => {
  it('has words for every cookie, in both languages', () => {
    for (const lang of ['bn', 'en'] as const) {
      const rows = privacyContent(lang).cookies.rows;
      // Every cookie that can be listed: with sign-up on, the join proof too.
      expect(Object.keys(rows).sort()).toEqual(cookiesListed(true).map((c) => c.key).sort());
      expect(Object.values(rows).every((w) => w.length > 10)).toBe(true);
    }
  });

  it('places the cookie list in the cookies part', () => {
    const part = privacyContent('en').sections.find((s) => s.id === 'cookies');
    expect(part?.body).toContainEqual({ slot: 'cookies' });
  });
});

describe('/privacy, a member’s position (network step 2, B32)', () => {
  const positionLines = (lang: 'bn' | 'en', signup: boolean) => texts(privacyContent(lang, signup).sections.filter((s) => s.id === 'position'));
  it('says what is kept only while sign-up is switched on', () => {
    expect(positionLines('en', true).some((l) => l.includes('**Where I am now**') && l.includes('only the latest one, locked'))).toBe(true);
    expect(positionLines('bn', true).some((l) => l.includes('**আমি এখন যেখানে আছি**'))).toBe(true);
    expect(positionLines('en', false).some((l) => l.includes('Where I am now'))).toBe(false);
    expect(positionLines('bn', false).some((l) => l.includes('আমি এখন যেখানে আছি'))).toBe(false);
    for (const lang of ['bn', 'en'] as const) expect(positionLines(lang, true)).toHaveLength(positionLines(lang, false).length + 1);
  });
});
