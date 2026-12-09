import { describe, expect, it } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import { correctionPath, indicatorFact } from './IndicatorList';

const bn = translator('bn');
const en = translator('en');
const TODAY = '2026-12-09';

describe('indicator sentences', () => {
  it('state the numbers neutrally, in both languages', () => {
    const single = { code: 'single_bidder' as const, recordId: 'C-1', detail: { bids_received: 1, documents_sold: 4 } };
    expect(indicatorFact(single, bn, 'bn', TODAY)).toBe('এই টেন্ডারে ১টি দর জমা পড়েছে। টেন্ডারের কাগজ বিক্রি হয়েছিল ৪টি।');
    expect(indicatorFact(single, en, 'en', TODAY)).toBe('This tender received 1 bid. 4 tender documents had been sold.');
    expect(indicatorFact({ ...single, detail: { bids_received: 1, documents_sold: 1 } }, en, 'en', TODAY)).toBe('This tender received 1 bid.');

    const overdue = { code: 'overdue' as const, recordId: 'C-1', detail: { due: '2026-03-02', days_past: 1 } };
    expect(indicatorFact(overdue, en, 'en', TODAY)).toBe('The work was due to finish on 2 March 2026. 282 days later it is still not shown as completed.');

    const far = { code: 'far_from_estimate' as const, recordId: 'C-1', detail: { contract_taka: 1167133.01, estimate_taka: 1499990, difference_share: -0.2219 } };
    expect(indicatorFact(far, en, 'en', TODAY)).toBe('The contract is Tk 11.7 lakh against an estimate of Tk 15 lakh — 22% less.');
    expect(indicatorFact(far, bn, 'bn', TODAY)).toBe('চুক্তির মূল্য ৳ ১১.৭ লাখ, আনুমানিক খরচ ছিল ৳ ১৫ লাখ — ২২% কম।');

    const dominant = { code: 'dominant_firm' as const, recordId: 'C-1', detail: { firm_share: 0.7361, office_contracts: 6, fiscal_year: '2022-23' } };
    expect(indicatorFact(dominant, en, 'en', TODAY)).toMatch(/^In fiscal year .+ one firm holds 74% of the value of this office’s 6 contracts — the firm of this work\.$/);
  });

  it('say nothing rather than a sentence with a gap', () => {
    expect(indicatorFact({ code: 'far_from_estimate', recordId: null, detail: {} }, en, 'en', TODAY)).toBeNull();
  });

  it('link a reply to the record and the indicator', () => {
    expect(correctionPath('C-121956', 'far_from_estimate')).toBe('/corrections?record=C-121956&indicator=far_from_estimate');
    expect(correctionPath('C-1')).toBe('/corrections?record=C-1');
    expect(correctionPath(null)).toBe('/corrections');
  });
});
