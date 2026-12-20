import { describe, expect, it } from 'vitest';
import type { WorkRecord } from '@/lib/data/works';
import { letterFacts, type LetterInput } from './letter-facts';

function record(kind: WorkRecord['kind'], over: Partial<WorkRecord> = {}): WorkRecord {
  const blank = Object.fromEntries(
    ['sourceUrl', 'titleEn', 'titleBn', 'description', 'ministry', 'organization', 'officeName', 'officeId', 'procurementNature', 'procurementMethod', 'fundingSource', 'developmentPartner', 'projectCode', 'projectName', 'packageNo', 'tenderId', 'valueTaka', 'valueKind', 'fiscalYear', 'publishedAt', 'closesAt', 'opensAt', 'signedAt', 'plannedStart', 'plannedCompletion', 'actualEnd', 'status', 'firmId', 'nBids', 'officialName', 'officialDesignation', 'officialPhone', 'officialEmail', 'officeAddress', 'syncedAt'].map((k) => [k, null]),
  );
  return { ...blank, recordId: `${kind[0].toUpperCase()}-1`, kind, detail: {}, ...over } as WorkRecord;
}

function work(over: Partial<LetterInput> = {}): LetterInput {
  return {
    recordId: 'C-1',
    titleEn: null,
    titleBn: null,
    records: [],
    office: null,
    firm: null,
    estimateTaka: null,
    contractTaka: null,
    fiscalYear: null,
    card: { title: null, valueTaka: null, valueKind: null } as LetterInput['card'],
    publishedAt: null,
    closesAt: null,
    signedAt: null,
    plannedCompletion: null,
    ...over,
  };
}

describe('letterFacts', () => {
  it('reads the office, the ids, the value and the dates the work page shows', () => {
    const tender = record('tender', { recordId: 'T-9', tenderId: '449328', packageNo: 'PKG-1', officialName: 'A. Officer', officialDesignation: 'Executive Engineer', officeAddress: 'Gazipur' });
    const contract = record('contract', { recordId: 'C-1', detail: { contract_no: 'LGED/12' } });
    const facts = letterFacts(
      work({
        titleEn: 'Construction of a classroom',
        records: [tender, contract],
        office: { officeId: 'o1', name: 'Executive Engineer, LGED', ministry: null, organization: null, districtId: null, address: null, nWorks: null, totalTaka: null },
        contractTaka: '6280000',
        publishedAt: '2019-01-10',
        signedAt: '2019-05-02',
        plannedCompletion: '2019-12-31',
      }),
      'en',
    );
    expect(facts).toMatchObject({
      recordId: 'C-1',
      title: 'Construction of a classroom',
      office: 'Executive Engineer, LGED',
      officeAddress: 'Gazipur',
      post: 'Executive Engineer',
      tenderId: '449328',
      packageNo: 'PKG-1',
      contractNo: 'LGED/12',
      value: { kind: 'contract', taka: 6280000 },
      hasContract: true,
    });
    expect(facts.dates).toEqual([
      { key: 'published', date: '2019-01-10' },
      { key: 'signed', date: '2019-05-02' },
      { key: 'completion', date: '2019-12-31' },
    ]);
  });

  it('carries the official’s post, never the name', () => {
    const facts = letterFacts(work({ records: [record('tender', { officialName: 'A. Officer', officialDesignation: 'Executive Engineer' })] }), 'en');
    expect(JSON.stringify(facts)).not.toContain('A. Officer');
  });

  it('invents nothing: unknown facts stay null', () => {
    const facts = letterFacts(work({ records: [record('plan')] }), 'bn');
    expect(facts).toMatchObject({ title: null, office: null, officeAddress: null, post: null, tenderId: null, contractNo: null, packageNo: null, value: null, dates: [], hasContract: false });
  });

  it('takes the plan’s estimate when nothing is signed, and a foreign amount as printed', () => {
    expect(letterFacts(work({ card: { title: 'Road', valueTaka: '1000000', valueKind: 'estimate' } as LetterInput['card'] }), 'en')).toMatchObject({
      title: 'Road',
      value: { kind: 'estimate', taka: 1000000 },
      hasContract: false,
    });
    const award = record('wb_award', { detail: { amount_usd: 125000 } });
    expect(letterFacts(work({ records: [award] }), 'en').value).toEqual({ kind: 'contract', amount: 125000, currency: 'USD' });
  });

  it('falls back to the office a record prints when the work has no office of its own', () => {
    const tender = record('tender', { officeName: 'Some Office' });
    expect(letterFacts(work({ records: [tender] }), 'en').office).toBe('Some Office');
  });

  it('names the tender a contract came from, with that tender\'s dates, and a package number once', () => {
    // A re-tender: the first notice (449328) was cancelled; the contract came from 504641, whose notice was never collected.
    const first = record('tender', { recordId: 'T-449328', tenderId: '449328', publishedAt: '2020-06-02', closesAt: '2020-06-22' });
    const contract = record('contract', { tenderId: '504641', detail: { contract_no: 'PKG/W2' }, packageNo: 'PKG/W2' });
    const facts = letterFacts(work({ records: [first, contract], publishedAt: '2020-06-02', closesAt: '2020-06-22', signedAt: '2021-06-17' }), 'en');
    expect(facts).toMatchObject({ tenderId: '504641', contractNo: 'PKG/W2', packageNo: null });
    expect(facts.dates).toEqual([{ key: 'signed', date: '2021-06-17' }]);
  });

  it('takes the tender\'s own dates when no contract is signed', () => {
    const tender = record('tender', { tenderId: '449328', packageNo: 'N/A' });
    const facts = letterFacts(work({ records: [tender], publishedAt: '2020-06-02', closesAt: '2020-06-22' }), 'en');
    expect(facts).toMatchObject({ tenderId: '449328', packageNo: null, hasContract: false });
    expect(facts.dates.map((d) => d.key)).toEqual(['published', 'closes']);
  });
});
