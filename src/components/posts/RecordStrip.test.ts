import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import type { Strip } from '@/lib/posts/types';
import { RecordStrip } from './RecordStrip';

// The strip under a post (docs/specs/network-3-posts, C22; the words of §5), from the finished words
// that src/lib/posts/strip.ts makes.

const STRIPS: Record<string, Strip> = {
  work: { kind: 'work', href: '/w/C-1', stage: 'completed', workType: 'road' },
  moved: { kind: 'work', href: '/w/C-1', stage: 'completed', workType: 'road', thatDay: { stage: 'under_way' } },
  oldPlan: { kind: 'work', href: '/w/P-1', stage: 'planned', planStale: true, workType: 'road' },
  wasOldPlan: { kind: 'work', href: '/w/L-1', stage: 'completed', workType: 'road', thatDay: { stage: 'planned', planStale: 'council' } },
  place: { kind: 'place', href: '/place/test', where: 'Upazila in Test District', population: 'Population 1,000 (2022)' },
  placeOnly: { kind: 'place', href: '/place/test', where: 'Upazila in Test District', population: null },
  office: { kind: 'office', href: '/office/1', organization: 'Test Department', district: 'Test District' },
  organization: { kind: 'office', href: '/office/1', organization: 'Test Department', district: null },
  district: { kind: 'office', href: '/office/1', organization: null, district: 'Test District' },
  firm: { kind: 'firm', href: '/firm/1', label: 'Address', address: '1 Test Road' },
  name: { kind: 'name', href: '/firm/1', name: 'Test Traders' },
};

const SAID = {
  bn: {
    work: 'নথিতে: কাজ শেষরাস্তা',
    moved: 'নথিতে: কাজ শেষরাস্তা সেদিন: কাজ চলছে',
    oldPlan: 'নথিতে: পরিকল্পনায়, টেন্ডার দেখা যায়নিরাস্তা',
    wasOldPlan: 'নথিতে: কাজ শেষরাস্তা সেদিন: পরিকল্পনায় ছিল, পরে খবর নেই',
    place: 'নথিতে: Upazila in Test District·Population 1,000 (2022)',
    placeOnly: 'নথিতে: Upazila in Test District',
    office: 'নথিতে: Test Department·Test District',
    organization: 'নথিতে: Test Department',
    district: 'নথিতে: Test District',
    firm: 'নথিতে: Address: 1 Test Road',
    name: 'নথিতে: Test Traders',
  },
  en: {
    work: 'In the record: CompletedRoad',
    moved: 'In the record: CompletedRoad that day: Under way',
    oldPlan: 'In the record: Planned, no tender seenRoad',
    wasOldPlan: 'In the record: CompletedRoad that day: Planned, no later news',
    place: 'In the record: Upazila in Test District·Population 1,000 (2022)',
    placeOnly: 'In the record: Upazila in Test District',
    office: 'In the record: Test Department·Test District',
    organization: 'In the record: Test Department',
    district: 'In the record: Test District',
    firm: 'In the record: Address: 1 Test Road',
    name: 'In the record: Test Traders',
  },
} as const;

const html = (strip: Strip, lang: 'bn' | 'en') => renderToStaticMarkup(createElement(RecordStrip, { strip, lang, t: translator(lang) }));
const text = (markup: string) => markup.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '');

describe.each(['bn', 'en'] as const)('the strip under a post (%s)', (lang) => {
  it.each(Object.keys(SAID[lang]) as (keyof (typeof SAID)['en'])[])('%s: “In the record”, the facts, and one link to the page round all of it', (name) => {
    const markup = html(STRIPS[name], lang);
    expect(text(markup)).toBe(SAID[lang][name]);
    // The link opens first, closes last, and no other stands inside it.
    expect(markup).toMatch(new RegExp(`^<a [^>]*href="${STRIPS[name].href}"`));
    expect(markup).toMatch(/<\/a>$/);
    expect(markup.match(/<a[ >]/g)).toHaveLength(1);
    expect(markup).toContain('data-testid="record-strip"');
  });

  it('puts no paragraph where one may not stand', () => {
    // A firm's address is a <p>: only blocks may be round it, or the browser closes them early.
    const before = html(STRIPS.firm, lang).split('<p')[0];
    const open = [...before.matchAll(/<(\/?)(\w+)[^>]*?(\/?)>/g)].reduce<string[]>((stack, [, close, tag, self]) => (close ? stack.slice(0, -1) : self ? stack : [...stack, tag]), []);
    expect(open).toEqual(['a', 'div']);
  });
});

it('can be drawn on the phone too: no hook, no translator of the request, nothing of the server’s side', () => {
  const source = readFileSync(new URL('./RecordStrip.tsx', import.meta.url), 'utf8');
  const values = [...source.matchAll(/^import (?!type )[^;]*from '([^']+)'/gm)].map((m) => m[1]);
  expect(values.length).toBeGreaterThan(2);
  for (const from of values) expect(from).not.toMatch(/server|^@\/lib\/(data|db|follow|posts)|PageHeader/);
  expect(source).not.toMatch(/\buse[A-Z]\w*\(|\bgetT\(\)|'use client'/);
});
