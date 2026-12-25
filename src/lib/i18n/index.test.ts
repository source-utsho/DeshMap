import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tenderStageNow } from '../data/tender-now';
import { makeTranslator, splitKey } from './core';
import {
  ALL_PLACE_TIERS,
  changeLanguageLabel,
  displayStage,
  feedStage,
  indicatorName,
  indicatorRule,
  INDICATOR_CODES,
  isIndicatorCode,
  isLang,
  isPrecision,
  isStageKey,
  isWorkType,
  langTag,
  languageName,
  NAMESPACES,
  parseLang,
  PLACE_TIERS,
  placeTierLabel,
  precisionBadge,
  PRECISIONS,
  precisionShape,
  RECORD_KINDS,
  undatedIsUnpublished,
  recordKindLabel,
  STAGE_KEYS,
  stageDateLabel,
  planDateKind,
  stageLabel,
  uiWord,
  valueKindLabel,
  VALUE_KINDS,
  WORK_TYPES,
  workTypeLabel,
  type Message,
} from './index';
import { BN, CATALOG, CLIENT_NAMESPACES, MESSAGE_KEYS, messagesFor, t, translator } from './messages';

const BENGALI = /[ঀ-৿]/;
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
/** Every form of a message: itself, or its one and other forms. */
const forms = (m: Message): string[] => (typeof m === 'string' ? [m] : [m.one, m.other]);
const bnOf = (key: string): string => {
  const [ns, rest] = splitKey(key);
  return (BN as unknown as Record<string, Record<string, string>>)[ns][rest];
};
const enOf = (key: string): Message => {
  const [ns, rest] = splitKey(key);
  return CATALOG.en[ns as keyof typeof CATALOG.en][rest];
};

describe('message files', () => {
  const dir = new URL('./messages/', import.meta.url);
  it('exist for every namespace in both languages, and nothing else', () => {
    for (const lang of ['bn', 'en']) {
      const files = readdirSync(new URL(`${lang}/`, dir)).filter((f) => f.endsWith('.ts')).map((f) => f.replace(/\.ts$/, ''));
      expect(files.sort(), lang).toEqual([...NAMESPACES].sort());
    }
  });
  it('each export the namespace under its own name', () => {
    for (const ns of NAMESPACES) {
      for (const lang of ['bn', 'en']) {
        const text = readFileSync(new URL(`${lang}/${ns}.ts`, dir), 'utf8');
        expect(text, `${lang}/${ns}.ts`).toMatch(new RegExp(`export const ${ns}\\b`));
      }
    }
  });
  it('have the same keys in bn and en, none empty', () => {
    for (const ns of NAMESPACES) expect(Object.keys(CATALOG.en[ns]).sort(), ns).toEqual(Object.keys(BN[ns]).sort());
    for (const key of MESSAGE_KEYS) {
      expect(bnOf(key).trim(), key).not.toBe('');
      for (const form of forms(enOf(key))) expect(form.trim(), key).not.toBe('');
    }
  });
  it('use the same placeholders in both languages, in every form', () => {
    for (const key of MESSAGE_KEYS) for (const form of forms(enOf(key))) expect(placeholders(form), key).toBe(placeholders(bnOf(key)));
  });
  it('give a two-form English message a count to choose by', () => {
    for (const key of MESSAGE_KEYS) if (typeof enOf(key) !== 'string') expect(placeholders(bnOf(key)), key).toContain('{n}');
  });
  it('keep Bangla in Bangla and English free of Bangla', () => {
    // Facebook is written in Latin letters in Bangla too (C17 m17).
    const brandNames = new Set(['map.attribution.osm', 'map.attribution.protomaps', 'admin.signup.made.facebook']);
    for (const key of MESSAGE_KEYS) {
      if (!brandNames.has(key)) expect(BENGALI.test(bnOf(key)), key).toBe(true);
      for (const form of forms(enOf(key))) expect(BENGALI.test(form), key).toBe(false);
    }
  });
  it('name keys namespace.key, the key itself free of the namespace', () => {
    expect(new Set(MESSAGE_KEYS).size).toBe(MESSAGE_KEYS.length);
    for (const key of MESSAGE_KEYS) {
      const [ns, rest] = splitKey(key);
      expect(NAMESPACES as readonly string[]).toContain(ns);
      expect(rest, key).toMatch(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/);
    }
  });
});

describe('t', () => {
  it('returns the string for the language', () => {
    expect(t('bn', 'map.action.nearMe')).toBe('আমার কাছে');
    expect(t('en', 'map.action.nearMe')).toBe('Near me');
  });
  it('fills placeholders, numbers grouped and in the language’s digits', () => {
    expect(t('bn', 'common.count.works', { n: 42 })).toBe('৪২টি কাজ');
    expect(t('en', 'common.count.works', { n: 42 })).toBe('42 works');
    expect(t('bn', 'common.count.works', { n: 12345 })).toBe('১২,৩৪৫টি কাজ');
    expect(t('en', 'common.count.works', { n: 1234567 })).toBe('12,34,567 works');
    expect(t('bn', 'common.count.works', { n: '১,২০০' })).toBe('১,২০০টি কাজ');
  });
  it('writes a negative with a real minus sign, and keeps up to two decimals', () => {
    expect(t('bn', 'common.count.works', { n: -3 })).toBe('−৩টি কাজ');
    expect(t('en', 'common.count.works', { n: 2.5 })).toBe('2.5 works');
  });
  it('uses the English singular for exactly one', () => {
    expect(t('en', 'common.count.works', { n: 1 })).toBe('1 work');
    expect(t('en', 'common.count.works', { n: 0 })).toBe('0 works');
    expect(t('bn', 'common.count.works', { n: 1 })).toBe('১টি কাজ');
  });
  it('leaves an unfilled placeholder visible rather than printing "undefined"', () => {
    // @ts-expect-error — the type asks for every placeholder; this checks what happens without the type.
    expect(t('en', 'common.synced.at', {})).toBe('Last checked: {when}');
  });
  it('fills a message that has no placeholders as it is', () => {
    expect(t('en', 'common.action.search')).toBe('Search');
  });
  it('translator binds the language', () => {
    expect(translator('en')('common.action.search')).toBe('Search');
    expect(translator('bn')('feed.section.tender_open')).toBe('এখন টেন্ডার খোলা');
  });
});

describe('messages sent to the browser', () => {
  it('are only the asked namespaces of one language', () => {
    const bundle = messagesFor('en', ['common', 'feed']);
    expect(Object.keys(bundle).sort()).toEqual(['common', 'feed']);
    expect(bundle.common?.['action.close']).toBe('Close');
  });
  it('cover what the map shell needs on every page', () => {
    expect(CLIENT_NAMESPACES).toEqual(expect.arrayContaining(['common', 'map', 'feed', 'search', 'offline']));
  });
  it('translate like the server does, and give the key back (reported) when a namespace was not sent', () => {
    const missing: string[] = [];
    const tr = makeTranslator('bn', messagesFor('bn', ['common']), (key) => missing.push(key));
    expect(tr('common.count.works', { n: 7 })).toBe('৭টি কাজ');
    expect(tr('about.page.title')).toBe('about.page.title');
    expect(missing).toEqual(['about.page.title']);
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
  it('names each language in itself', () => {
    expect(languageName('bn')).toBe('বাংলা');
    expect(languageName('en')).toBe('English');
    expect(changeLanguageLabel('bn')).toBe('ভাষা বদলান');
    expect(changeLanguageLabel('en')).toBe('Change language');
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
      ['স্থান জানা নেই', 'Place not known'],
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
      for (const past of [true, false]) {
        expect(BENGALI.test(stageDateLabel(s, 'bn', past)), s).toBe(true);
        expect(stageDateLabel(s, 'en', past)).toMatch(/^[A-Z]/);
      }
    }
    expect(stageLabel('tender_open', 'bn')).toBe('টেন্ডার খোলা');
    expect(stageLabel('completion_unpublished', 'en')).toBe('Completion not published');
    expect(isStageKey('overdue')).toBe(true);
    expect(isStageKey('completion_unpublished')).toBe(true);
    expect(isStageKey('late')).toBe(false);
  });
  // Independent check of R1: a relief office's notice read "Tender was expected 18 September 2024".
  it('dates a planned approval or order by when it was approved or ordered, a council line by its start', () => {
    expect(planDateKind('L-0123456789ab')).toBe('council');
    expect(planDateKind('E-694031d835ce18e1c0555f60')).toBe('approval');
    expect(planDateKind('R-286')).toBe('order');
    expect(planDateKind('DL-476')).toBe('order');
    for (const id of ['P-1', 'T-1', 'C-1', 'A-224402300', 'AP-0123456789ab', null]) expect(planDateKind(id), String(id)).toBeNull();
    expect(stageDateLabel('planned', 'en', true, { recordId: 'DL-388' })).toBe('Ordered');
    expect(stageDateLabel('planned', 'en', true, { recordId: 'E-x' })).toBe('Approved');
    expect(stageDateLabel('planned', 'bn', true, { recordId: 'R-1' })).toBe('আদেশ দেওয়া হয়েছে');
    expect(stageDateLabel('planned', 'en', true, { recordId: 'L-1' })).toBe('Work was to start');
    expect(stageDateLabel('planned', 'en', true, { recordId: 'P-1' })).toBe('Tender was expected');
    expect(stageDateLabel('planned', 'en', false, { council: true })).toBe('Work to start');
    expect(stageDateLabel('under_way', 'en', true, { recordId: 'E-x' })).toBe('Was due to finish');
  });
  it('shows overdue instead of a stage that is still running, never instead of a final one', () => {
    expect(displayStage('under_way', true)).toBe('overdue');
    expect(displayStage('tender_closed', true)).toBe('overdue');
    expect(displayStage('under_way', false)).toBe('under_way');
    expect(displayStage('completed', true)).toBe('completed');
    expect(displayStage('cancelled', true)).toBe('cancelled');
  });
  it('says "completion not published" exactly where etl.feed_stage does', () => {
    const today = '2026-12-09';
    const base = { stage: 'under_way' as const, overdue: false, statusPublished: false, plannedCompletion: '2026-06-30' };
    expect(feedStage(base, today)).toBe('completion_unpublished');
    expect(feedStage({ ...base, statusPublished: true }, today)).toBe('under_way');
    expect(feedStage({ ...base, plannedCompletion: '2027-06-30' }, today)).toBe('under_way');
    expect(feedStage({ ...base, plannedCompletion: today }, today)).toBe('under_way');
    expect(feedStage({ ...base, plannedCompletion: null }, today)).toBe('under_way');
    expect(feedStage({ ...base, plannedCompletion: null, council: true }, today)).toBe('completion_unpublished');
    expect(feedStage({ ...base, plannedCompletion: null, council: true, statusPublished: true }, today)).toBe('under_way');
    expect(feedStage({ ...base, stage: 'planned', plannedCompletion: null, council: true }, today)).toBe('planned');
    // round 2, R1: an award published outside e-GP with no date is like a council's line
    for (const id of ['L-0123456789ab', 'WN-OP00100015', 'WC-1878174', 'B-12840', 'BN-4003', 'MC-99d4607a5b992c4fc1460c76-1', 'MN-isdb-2059']) {
      expect(undatedIsUnpublished(id), id).toBe(true);
    }
    for (const id of ['C-520801', 'T-1', 'P-1', 'G-x', 'A-224402300', 'ER-1', 'R-1', 'AP-0123456789ab', null]) expect(undatedIsUnpublished(id), String(id)).toBe(false);
    expect(feedStage({ ...base, overdue: true, statusPublished: true }, today)).toBe('overdue');
    expect(feedStage({ ...base, stage: 'completed' }, today)).toBe('completed');
    expect(feedStage({ ...base, stage: 'planned', plannedCompletion: '2020-01-01' }, today)).toBe('planned');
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
    expect(uiWord('indicatorDisclaimer', 'en')).toBe('This is a fact from published data, not a finding of wrongdoing.');
    expect(isIndicatorCode('single_bidder')).toBe(true);
    expect(isIndicatorCode('bribery')).toBe(false);
  });
  it('labels place tiers, the country included', () => {
    expect(PLACE_TIERS.map((tier) => placeTierLabel(tier, 'bn'))).toEqual(['বিভাগ', 'জেলা', 'উপজেলা', 'সিটি কর্পোরেশন', 'পৌরসভা', 'ইউনিয়ন']);
    expect(placeTierLabel('upazila', 'en')).toBe('Upazila');
    expect(ALL_PLACE_TIERS[0]).toBe('national');
    expect(placeTierLabel('national', 'bn')).toBe('দেশ');
  });
  it('labels value kinds and record kinds in both languages', () => {
    expect(valueKindLabel('estimate', 'bn')).toBe('আনুমানিক খরচ');
    expect(valueKindLabel('contract', 'en')).toBe('Contract value');
    for (const kind of VALUE_KINDS) expect(BENGALI.test(valueKindLabel(kind, 'bn'))).toBe(true);
    for (const kind of RECORD_KINDS) {
      expect(BENGALI.test(recordKindLabel(kind, 'bn'))).toBe(true);
      expect(BENGALI.test(recordKindLabel(kind, 'en'))).toBe(false);
    }
  });
});

// Review rounds 1-2 (9 Dec 2026): a stale plan is not live "Planned"; a council's has no tender to wait for.
describe('stageChipLabel', () => {
  it('says what is true of a stale plan', async () => {
    const { stageChipLabel } = await import('./glossary');
    expect(stageChipLabel('planned', 'en')).toBe('Planned');
    expect(stageChipLabel('planned', 'en', true)).toBe('Planned, no tender seen');
    expect(stageChipLabel('planned', 'en', 'council')).toBe('Planned, no later news');
    expect(stageChipLabel('planned', 'bn', 'council')).toBe('পরিকল্পনায় ছিল, পরে খবর নেই');
    expect(stageChipLabel('under_way', 'en', 'council')).toBe('Under way');
  });
});

// (src/lib/data/tender-now.ts) Review round 4 (10 Dec 2026): "Tender open" beside "Closed … yesterday" until the hourly refresh.
describe('tenderStageNow', () => {
  it('closes an open tender once its closing day (Dhaka) has passed', () => {
    expect(tenderStageNow('tender_open', '2026-12-09T11:45:00.000Z', '2026-12-10')).toBe('tender_closed');
    // 17:45 Dhaka on the 9th is still the 9th; 23:30 UTC on the 9th is the 10th in Dhaka
    expect(tenderStageNow('tender_open', '2026-12-09T11:45:00.000Z', '2026-12-09')).toBe('tender_open');
    expect(tenderStageNow('tender_open', '2026-12-09T23:30:00.000Z', '2026-12-10')).toBe('tender_open');
    expect(tenderStageNow('tender_open', null, '2026-12-10')).toBe('tender_open');
    expect(tenderStageNow('under_way', '2020-01-01T00:00:00.000Z', '2026-12-10')).toBe('under_way');
  });
});
