import { readFileSync } from 'node:fs';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PlaceRef } from '@/lib/data';
import { translator } from '@/lib/i18n/messages';
import { FirmFacts, firmWords, OfficeFacts, officeWords, PlaceFacts, placeWords, WorkFacts } from './facts';

// The line of facts of each kind of page, as its header shows it: the words are written out here,
// so a change to the line is seen here before it is seen on four pages and under every post.

const country: PlaceRef = { placeId: 'BD', tier: 'national', nameBn: 'বাংলাদেশ', nameEn: 'Bangladesh', slug: 'bangladesh' };
const district: PlaceRef = { placeId: 'D-1', tier: 'district', nameBn: 'গাজীপুর', nameEn: 'Gazipur', slug: 'gazipur' };
const html = (el: ReactElement) => renderToStaticMarkup(el);
/** What a reader sees: the markup without its tags. */
const text = (el: ReactElement) => html(el).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '');
const dot = (s: string) => `<span class="whitespace-nowrap"><span aria-hidden="true" class="mx-1.5">·</span>${s}</span>`;
/** On a post's strip the dot goes with the space where the line breaks. */
const stripDot = (s: string) => `<span class="fact-dot"> </span><span class="whitespace-nowrap">${s}</span>`;

const WORDS = {
  bn: {
    country: 'সারা দেশ', division: 'বিভাগ', upazila: 'গাজীপুর জেলার একটি উপজেলা', population: 'জনসংখ্যা ১২,৩৪,৫৬৭ (২০২২)',
    district: 'গাজীপুর জেলা', address: 'ঠিকানা', road: 'রাস্তা', planned: 'পরিকল্পনায়', stale: 'পরিকল্পনায়, টেন্ডার দেখা যায়নি', staleCouncil: 'পরিকল্পনায় ছিল, পরে খবর নেই', completed: 'কাজ শেষ',
  },
  en: {
    country: 'The whole country', division: 'Division', upazila: 'Upazila in Gazipur District', population: 'Population 12,34,567 (2022)',
    district: 'Gazipur District', address: 'Address', road: 'Road', planned: 'Planned', stale: 'Planned, no tender seen', staleCouncil: 'Planned, no later news', completed: 'Completed',
  },
} as const;

describe.each(['bn', 'en'] as const)('the facts of a page (%s)', (lang) => {
  const t = translator(lang);
  const w = WORDS[lang];
  const placeHtml = (...[place, parent]: [Parameters<typeof placeWords>[0], PlaceRef | null]) => html(createElement(PlaceFacts, placeWords(place, parent, lang, t)));

  it('a place: what it is and in what, then its population after a dot', () => {
    expect(placeHtml({ tier: 'upazila', population: 1234567 }, district)).toBe(w.upazila + dot(w.population));
  });

  it('a place right under the country is named by its kind alone; the country is the whole country', () => {
    expect(placeHtml({ tier: 'division', population: 1234567 }, country)).toBe(w.division + dot(w.population));
    expect(placeHtml({ tier: 'division', population: null }, null)).toBe(w.division);
    expect(placeHtml({ tier: 'national', population: 1234567 }, null)).toBe(w.country + dot(w.population));
  });

  it('a population of 0 or none is left out, with its dot', () => {
    for (const population of [0, null]) {
      expect(placeWords({ tier: 'upazila', population }, district, lang, t)).toEqual({ where: w.upazila, population: null });
      expect(placeHtml({ tier: 'upazila', population }, district)).toBe(w.upazila);
    }
  });

  it('an office: its organisation, then its district as a link', () => {
    const link = `<a href="/place/gazipur">${w.district}</a>`;
    const office = (organization: string | null, d: PlaceRef | null) => html(createElement(OfficeFacts, officeWords({ organization, district: d }, lang)!));
    expect(office('Test Department', district)).toBe(`Test Department${dot(link)}`);
    expect(office('Test Department', null)).toBe('Test Department');
    expect(office(null, district)).toBe(link);
    expect(office('', district)).toBe(link);
  });

  it('an office inside a link of its own: the same words, with no link among them', () => {
    const plain = (organization: string | null, d: PlaceRef | null) => html(createElement(OfficeFacts, { ...officeWords({ organization, district: d }, lang)!, plain: true }));
    expect(plain('Test Department', district)).toBe(`Test Department${stripDot(w.district)}`);
    expect(plain('Test Department', null)).toBe('Test Department');
    expect(plain(null, district)).toBe(w.district);
  });

  it('an office or a firm with no fact has no words, so its header draws no empty box', () => {
    for (const none of [null, '']) {
      expect(officeWords({ organization: none, district: null }, lang)).toBeNull();
      expect(firmWords({ address: none }, t)).toBeNull();
    }
  });

  it('a firm: its address, which a screen reader is told is one', () => {
    expect(html(createElement(FirmFacts, firmWords({ address: '1 Test Road' }, t)!))).toBe(`<p class="min-w-0 break-words"><span class="sr-only">${w.address}: </span>1 Test Road</p>`);
  });

  it('a work: its stage and type; an old plan says so, a council’s in its own words', () => {
    const work = (planStale?: boolean | 'council') => createElement(WorkFacts, { stage: 'planned', planStale, workType: 'road', lang });
    expect(text(work())).toBe(w.planned + w.road);
    expect(text(work(true))).toBe(w.stale + w.road);
    expect(text(work('council'))).toBe(w.staleCouncil + w.road);
    expect(html(work())).not.toContain('data-plan-stale');
    for (const planStale of [true, 'council'] as const) expect(html(work(planStale))).toContain('data-plan-stale');
    // Only a plan goes stale: any other stage keeps its own words.
    expect(text(createElement(WorkFacts, { stage: 'completed', planStale: true, workType: 'road', lang }))).toBe(w.completed + w.road);
  });
});

it('the facts can be drawn on the phone: no hook, no translator of the request, no value from the server’s side', () => {
  const source = readFileSync(new URL('./facts.tsx', import.meta.url), 'utf8');
  const values = [...source.matchAll(/^import (?!type )[^;]*from '([^']+)'/gm)].map((m) => m[1]);
  expect(values.length).toBeGreaterThan(3);
  for (const from of values) expect(from).not.toMatch(/server|^@\/lib\/(data|db|follow)|PageHeader/);
  expect(source).not.toMatch(/\buse[A-Z]\w*\(|\bgetT\(\)/);
});
