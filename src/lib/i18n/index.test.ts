import { describe, expect, it } from 'vitest';
import { bn } from './bn';
import { en } from './en';
import {
  displayStage,
  indicatorName,
  indicatorRule,
  INDICATOR_CODES,
  isIndicatorCode,
  isLang,
  isPrecision,
  isStageKey,
  isWorkType,
  langTag,
  MESSAGE_KEYS,
  parseLang,
  PLACE_TIERS,
  placeTierLabel,
  precisionBadge,
  PRECISIONS,
  precisionShape,
  STAGE_KEYS,
  stageLabel,
  t,
  translator,
  WORK_TYPES,
  workTypeLabel,
  type Message,
} from './index';

const BENGALI = /[ঀ-৿]/;
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
/** Every form of a message: itself, or its one and other forms. */
const forms = (m: Message): string[] => (typeof m === 'string' ? [m] : [m.one, m.other]);

describe('dictionaries', () => {
  it('have the same keys in bn and en, none empty', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(bn).sort());
    for (const key of MESSAGE_KEYS) {
      expect(bn[key].trim(), key).not.toBe('');
      for (const form of forms(en[key])) expect(form.trim(), key).not.toBe('');
    }
  });
  it('use the same placeholders in both languages, in every form', () => {
    for (const key of MESSAGE_KEYS) for (const form of forms(en[key])) expect(placeholders(form), key).toBe(placeholders(bn[key]));
  });
  it('give a two-form English message a count to choose by', () => {
    for (const key of MESSAGE_KEYS) if (typeof en[key] !== 'string') expect(placeholders(bn[key]), key).toContain('{n}');
  });
  it('keep English free of Bangla (except the language names)', () => {
    for (const key of MESSAGE_KEYS) {
      if (key === 'lang.bn') continue;
      for (const form of forms(en[key])) expect(BENGALI.test(form), key).toBe(false);
    }
  });
});

describe('t', () => {
  it('returns the string for the language', () => {
    expect(t('bn', 'action.nearMe')).toBe('আমার কাছে');
    expect(t('en', 'action.nearMe')).toBe('Near me');
  });
  it('fills placeholders, numbers grouped and in the language’s digits', () => {
    expect(t('bn', 'count.works', { n: 42 })).toBe('৪২টি কাজ');
    expect(t('en', 'count.works', { n: 42 })).toBe('42 works');
    expect(t('bn', 'count.works', { n: 12345 })).toBe('১২,৩৪৫টি কাজ');
    expect(t('en', 'count.works', { n: 1234567 })).toBe('12,34,567 works');
    expect(t('bn', 'count.works', { n: '১,২০০' })).toBe('১,২০০টি কাজ');
  });
  it('writes a negative with a real minus sign, and keeps up to two decimals', () => {
    expect(t('bn', 'count.works', { n: -3 })).toBe('−৩টি কাজ');
    expect(t('en', 'count.works', { n: 2.5 })).toBe('2.5 works');
  });
  it('uses the English singular for exactly one', () => {
    expect(t('en', 'count.works', { n: 1 })).toBe('1 work');
    expect(t('en', 'count.works', { n: 0 })).toBe('0 works');
    expect(t('bn', 'count.works', { n: 1 })).toBe('১টি কাজ');
  });
  it('leaves an unfilled placeholder visible rather than printing "undefined"', () => {
    // @ts-expect-error — the type asks for every placeholder; this checks what happens without the type.
    expect(t('en', 'synced.at', {})).toBe('Last checked: {when}');
  });
  it('fills a message that has no placeholders as it is', () => {
    expect(t('en', 'action.search')).toBe('Search');
  });
  it('translator binds the language', () => {
    expect(translator('en')('action.search')).toBe('Search');
  });
});

describe('language parsing', () => {
  it('accepts only supported languages', () => {
    expect(parseLang('en')).toBe('en');
    expect(parseLang('bn')).toBe('bn');
    expect(parseLang('EN')).toBeNull();
    expect(parseLang('fr')).toBeNull();
    expect(parseLang(undefined)).toBeNull();
    expect(isLang('bn')).toBe(true);
    expect(isLang(1)).toBe(false);
    expect(langTag('bn')).toBe('bn-BD');
  });
});

describe('glossary', () => {
  it('has the exact precision badge texts of docs/DATA.md §5', () => {
    const expected: [string, string][] = [
      ['সঠিক স্থান', 'Exact place'],
      ['এই রাস্তায়', 'On this road'],
      ['এই ইউনিয়নের কোথাও', 'Somewhere in this union'],
      ['এই উপজেলার কোথাও', 'Somewhere in this upazila'],
      ['এই জেলার কোথাও', 'Somewhere in this district'],
      ['স্থান জানা নেই', 'Place not stated'],
    ];
    PRECISIONS.forEach((p, i) => {
      expect(precisionBadge(p, 'bn')).toBe(expected[i][0]);
      expect(precisionBadge(p, 'en')).toBe(expected[i][1]);
    });
  });
  it('draws a mark only for exact places and roads', () => {
    expect(PRECISIONS.map(precisionShape)).toEqual(['pin', 'line', 'area', 'area', 'area', 'none']);
    expect(isPrecision(3)).toBe(true);
    expect(isPrecision(7)).toBe(false);
    expect(isPrecision('3')).toBe(false);
  });
  it('labels every stage in both languages', () => {
    for (const s of STAGE_KEYS) {
      expect(BENGALI.test(stageLabel(s, 'bn')), s).toBe(true);
      expect(stageLabel(s, 'en')).toMatch(/^[A-Z]/);
    }
    expect(stageLabel('tender_open', 'bn')).toBe('টেন্ডার খোলা');
    expect(isStageKey('overdue')).toBe(true);
    expect(isStageKey('late')).toBe(false);
  });
  it('shows overdue instead of a stage that is still running, never instead of a final one', () => {
    expect(displayStage('under_way', true)).toBe('overdue');
    expect(displayStage('tender_closed', true)).toBe('overdue');
    expect(displayStage('under_way', false)).toBe('under_way');
    expect(displayStage('completed', true)).toBe('completed');
    expect(displayStage('cancelled', true)).toBe('cancelled');
  });
  it('labels all 17 work types of docs/DATA.md §4', () => {
    expect(WORK_TYPES).toHaveLength(17);
    for (const w of WORK_TYPES) {
      expect(BENGALI.test(workTypeLabel(w, 'bn')), w).toBe(true);
      expect(BENGALI.test(workTypeLabel(w, 'en')), w).toBe(false);
    }
    expect(isWorkType('road')).toBe(true);
    expect(isWorkType('roads')).toBe(false);
  });
  it('names every indicator neutrally with its rule', () => {
    for (const code of INDICATOR_CODES) {
      for (const lang of ['bn', 'en'] as const) {
        expect(indicatorName(code, lang)).not.toBe('');
        expect(indicatorRule(code, lang).length).toBeGreaterThan(20);
      }
      // Indicators are facts, not accusations: no loaded words in the labels.
      expect(`${indicatorName(code, 'en')} ${indicatorRule(code, 'en')}`).not.toMatch(/corrupt|fraud|suspicious|red flag|irregular/i);
    }
    expect(isIndicatorCode('single_bidder')).toBe(true);
    expect(isIndicatorCode('bribery')).toBe(false);
  });
  it('labels place tiers', () => {
    expect(PLACE_TIERS.map((tier) => placeTierLabel(tier, 'bn'))).toEqual(['বিভাগ', 'জেলা', 'উপজেলা', 'সিটি কর্পোরেশন', 'পৌরসভা', 'ইউনিয়ন']);
    expect(placeTierLabel('upazila', 'en')).toBe('Upazila');
  });
});
