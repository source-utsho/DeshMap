import { describe, expect, it } from 'vitest';
import type { WorkRecord } from '@/lib/data/works';
import { groupSource, humanizeKey, methodKey, parseFunding, printedAmount, publishedFields, publishedText, type FieldsInput } from './fields';

function record(kind: WorkRecord['kind'], over: Partial<WorkRecord> = {}): WorkRecord {
  return {
    recordId: `${kind[0].toUpperCase()}-1`,
    kind,
    sourceUrl: null,
    titleEn: null,
    titleBn: null,
    description: null,
    ministry: null,
    organization: null,
    officeName: null,
    officeId: null,
    procurementNature: null,
    procurementMethod: null,
    fundingSource: null,
    developmentPartner: null,
    projectCode: null,
    projectName: null,
    packageNo: null,
    tenderId: null,
    valueTaka: null,
    valueKind: null,
    fiscalYear: null,
    publishedAt: null,
    closesAt: null,
    opensAt: null,
    signedAt: null,
    plannedStart: null,
    plannedCompletion: null,
    actualEnd: null,
    status: null,
    firmId: null,
    nBids: null,
    officialName: null,
    officialDesignation: null,
    officialPhone: null,
    officialEmail: null,
    officeAddress: null,
    detail: {},
    syncedAt: null,
    ...over,
  };
}

describe('methodKey', () => {
  it('reads every spelling e-GP uses', () => {
    const cases: [string, string][] = [
      ['Open Tendering Method', 'otm'],
      ['OTM', 'otm'],
      ['Open Tendering Method (OTM)', 'otm'],
      ['Limited Tendering Method', 'ltm'],
      ['LTM', 'ltm'],
      ['Request For Quotation Unit Rate', 'rfqu'],
      ['Request For Quotation Unit Rate (RFQU)', 'rfqu'],
      ['RFQL', 'rfql'],
      ['Request For Quotation', 'rfq'],
      ['RFQ', 'rfq'],
      ['One stage Two Envelopes Tendering Method (OSTETM)', 'ostetm'],
      ['OSTETM', 'ostetm'],
      ['Two Stage Tendering Method', 'tstm'],
      ['Direct Procurement', 'dpm'],
      ['DPM', 'dpm'],
      ['Individual Consultant (IC)', 'ic'],
      ['Quality Cost Based Selection', 'qcbs'],
      ['Single Source Selection (SSS)', 'sss'],
      ['Selection under a Fixed Budget (SFB)', 'sfb'],
      ['Least Cost Selection', 'lcs'],
      ['Selection Based on Consultants Qualification', 'sbcq'],
      ['Community Service Organisation', 'cso'],
      ['Design Contest', 'dc'],
    ];
    for (const [raw, key] of cases) expect(methodKey(raw), raw).toBe(key);
    expect(methodKey('Something else')).toBeNull();
    expect(methodKey(null)).toBeNull();
  });
});

describe('parseFunding', () => {
  it('splits the budget from the source and drops repeats', () => {
    expect(parseFunding('Government')).toEqual({ budget: null, sources: ['government'] });
    expect(parseFunding('Revenue Government')).toEqual({ budget: 'revenue', sources: ['government'] });
    expect(parseFunding('Development Government, Aid or Grant')).toEqual({ budget: 'development', sources: ['government', 'aid'] });
    expect(parseFunding('Own Fund Own fund')).toEqual({ budget: null, sources: ['own_fund'] });
    expect(parseFunding('Government, Own fund')).toEqual({ budget: null, sources: ['government', 'own_fund'] });
    expect(parseFunding('Aid or Grant')).toEqual({ budget: null, sources: ['aid'] });
  });

  it('leaves a text it does not fully understand as published', () => {
    expect(parseFunding('Government and World Bank')).toBeNull();
    expect(parseFunding('')).toBeNull();
    expect(parseFunding(null)).toBeNull();
  });
});

describe('publishedFields', () => {
  const plan = record('plan', {
    recordId: 'P-164451',
    ministry: 'Ministry of Local Government, Rural Development and Co-operatives',
    organization: 'Local Government Engineering Department (LGED)',
    officeName: 'Office of the Upazila Engineer, LGED, Kapasia, Gazipur',
    officeId: '42',
    procurementMethod: 'Open Tendering Method',
    fundingSource: 'Government, Aid or Grant',
    developmentPartner: 'World Bank',
    projectName: 'Fourth Primary Education Development Program',
    packageNo: 'e-Tender/PEDP4/GZP/KAP/2019-20/W2.00996',
    valueTaka: '7348446.0',
    fiscalYear: '2019-20',
    officialName: 'Md. Sohel Rana',
    detail: {
      signed_by: 'Md. Abdur Rashid Khan - Additional Chief Engineer',
      budget_type: 'Development',
      procurement_type: 'NCT',
      lots: [{ unit: 'Nos.', lot_no: '1', quantity: 1.0, description: 'Construction of Additional Classroom', estimate_taka: 7348446.0 }],
    },
  });
  const tender = record('tender', {
    recordId: 'T-449328',
    procurementMethod: 'Open Tendering Method (OTM)',
    fundingSource: 'Government, Aid or Grant',
    projectName: 'Not applicable',
    projectCode: '2242237900',
    tenderId: '449328',
    officeId: '42',
    officialName: 'Md. Abul Hasanat Mohiuddin',
    officialDesignation: 'Upazila Engineer',
    officialPhone: '06824-51371',
    officeAddress: 'Kapasia Upazila Parishad, Kapasia, Gazipur',
    detail: {
      lot: { lot_no: '1', location: 'Kapasia, Gazipur', security_taka: 180000, identification: 'Construction of Additional Classroom' },
      eligibility: 'As per TDS',
      document_price_taka: 2000,
      office_district: 'Gazipur',
      category: '"Construction work;Site preparation work"',
      pre_tender_meeting_start_at: '2020-06-03T06:00:00+00:00',
    },
  });
  const contract = record('contract', {
    recordId: 'C-520801',
    valueTaka: '6279295.770',
    procurementMethod: 'OTM',
    detail: {
      supplier: 'progotijvmst ( JVCA Partners [Business Share]: M.S. Traders [49.000%] , M/S Progoti Enterprise [51.000%] )',
      contractor_address: '430, Bara Bazar, Dhanmahal',
      contract_no: 'e-Tender/PEDP4/GZP/KAP/2019-20/W2.00996',
      work_location: 'Kapasia, Gazipur',
    },
  });
  const input: FieldsInput = {
    records: [plan, tender, contract],
    office: { officeId: '42', name: 'Office of the Upazila Engineer, LGED, Kapasia, Gazipur', ministry: null, organization: null, districtId: 'D-33', address: null, nWorks: 1, totalTaka: null },
    firm: { firmId: '1100295', name: 'progotijvmst', address: 'Kishoreganj', nContracts: 1, totalTaka: null, debarred: false },
    estimateTaka: '7348446.0',
    contractTaka: '6279295.770',
    fiscalYear: '2019-20',
  };
  const groups = publishedFields(input);
  const field = (key: string) => groups.flatMap((g) => g.fields).find((f) => f.key === key);

  it('groups in the order people ask: who, money, terms, firm, place', () => {
    expect(groups.map((g) => g.key)).toEqual(['buyer', 'money', 'tender', 'firm', 'place']);
  });

  it('reads each field once, from the record that knows it best', () => {
    // The tender notice names the official with a designation and a phone; the plan only a name.
    expect(field('official')).toEqual({ key: 'official', value: { type: 'text', text: 'Md. Abul Hasanat Mohiuddin, Upazila Engineer' }, recordId: 'T-449328' });
    expect(field('officialPhone')).toMatchObject({ value: { type: 'phone', text: '06824-51371' } });
    expect(field('method')).toMatchObject({ value: { type: 'method', method: 'otm' }, recordId: 'T-449328' });
    expect(field('office')).toMatchObject({ value: { type: 'office', officeId: '42' } });
    expect(field('planApprovedBy')).toMatchObject({ recordId: 'P-164451' });
  });

  it('the money: estimate from the plan, the contract value, funding in parts, the partner', () => {
    expect(field('estimate')).toMatchObject({ value: { type: 'taka', taka: 7348446 }, recordId: 'P-164451' });
    expect(field('contractValue')).toMatchObject({ value: { type: 'taka', taka: 6279295.77 }, recordId: 'C-520801' });
    expect(field('funding')).toMatchObject({ value: { type: 'funding', budget: null, sources: ['government', 'aid'] } });
    // The budget comes from its own column when the funding text does not say it.
    expect(field('budget')).toMatchObject({ value: { type: 'budget', budget: 'development' } });
    expect(field('developmentPartner')).toMatchObject({ value: { text: 'World Bank' } });
    // "Not applicable" is not a project name; the code still is.
    expect(field('project')).toMatchObject({ value: { type: 'project', name: null, code: '2242237900' } });
  });

  it('the terms: security and fee in taka, eligibility as written, one plain lot left out', () => {
    expect(field('security')).toMatchObject({ value: { type: 'taka', taka: 180000 } });
    expect(field('documentFee')).toMatchObject({ value: { type: 'taka', taka: 2000 } });
    expect(field('eligibility')).toMatchObject({ value: { text: 'As per TDS' } });
    expect(field('reach')).toMatchObject({ value: { reach: 'national' } });
    expect(field('category')).toBeUndefined();
    expect(field('preTenderMeeting')).toMatchObject({ value: { type: 'datetime' } });
    expect(field('lots')).toBeUndefined();
  });

  it('the firm, its joint-venture partners and the place as written', () => {
    expect(field('firm')).toMatchObject({ value: { type: 'firm', firmId: '1100295' } });
    expect(field('firmAddress')).toMatchObject({ value: { text: '430, Bara Bazar, Dhanmahal' }, recordId: 'C-520801' });
    expect(field('partners')?.value).toMatchObject({ type: 'text' });
    expect(field('workLocation')).toMatchObject({ value: { text: 'Kapasia, Gazipur' }, recordId: 'C-520801' });
    expect(field('lotLocation')).toMatchObject({ value: { text: 'Kapasia, Gazipur' } });
    expect(field('officeDistrict')).toMatchObject({ value: { text: 'Gazipur' } });
  });

  it('lists lots when there are several, with the tender’s security on its lot', () => {
    const many = publishedFields({
      ...input,
      records: [
        record('plan', {
          detail: {
            lots: [
              { lot_no: '1', description: 'Road A', quantity: 1, estimate_taka: 100 },
              { lot_no: '2', description: 'Road B', quantity: 1, estimate_taka: 200 },
            ],
          },
        }),
        record('tender', { detail: { lot: { lot_no: '1', security_taka: 5000, location: 'Kapasia' } } }),
      ],
    });
    const lots = many.flatMap((g) => g.fields).find((f) => f.key === 'lots');
    expect(lots?.value).toMatchObject({
      type: 'lots',
      lots: [
        { no: '1', description: 'Road A', estimateTaka: 100, securityTaka: 5000, location: 'Kapasia' },
        { no: '2', description: 'Road B', estimateTaka: 200, securityTaka: null },
      ],
    });
  });

  it('a council work: the allocation, nothing invented', () => {
    const local = publishedFields({
      records: [record('local_work', { recordId: 'L-1', organization: 'Union Parishad', officeName: 'Rajanagar Union Union Parishad', valueTaka: '120000', fiscalYear: '2078-79' })],
      office: null,
      firm: null,
      estimateTaka: null,
      contractTaka: null,
      fiscalYear: null,
    });
    const all = local.flatMap((g) => g.fields);
    // The year as the portal printed it, even when it is plainly another calendar's.
    expect(all.map((f) => f.key)).toEqual(['organization', 'office', 'allocation', 'fiscalYear']);
  });
});

describe('publishedText', () => {
  it('treats e-GP\'s placeholders for an empty field as empty', () => {
    for (const v of ['', '  ', 'N/A', 'na', 'Not applicable', '-', '--', 'None', null, undefined]) expect(publishedText(v)).toBeNull();
    expect(publishedText(' LGED/12 ')).toBe('LGED/12');
  });
});

describe('humanizeKey', () => {
  it('turns a field name into words', () => {
    expect(humanizeKey('planned_notification_of_award')).toBe('Planned notification of award');
    expect(humanizeKey('n_lots')).toBe('N lots');
  });
});

describe('groupSource', () => {
  it('names the record most facts of a group come from, once (review round 1)', () => {
    expect(groupSource([{ recordId: 'T-1' }, { recordId: 'T-1' }, { recordId: null }])).toBe('T-1');
    expect(groupSource([{ recordId: 'T-1' }, { recordId: 'C-2' }, { recordId: 'C-2' }])).toBe('C-2');
    expect(groupSource([{ recordId: null }])).toBeNull();
  });
});

// Review round 4 (10 Dec 2026): C-573420's "Contract value" was the sum of its two contracts.
describe('publishedFields of a work of two contracts', () => {
  it('shows each contract with its own value, and the sum from no one record', () => {
    const a = record('contract', { recordId: 'C-573420', valueTaka: '7909334.25' });
    const b = record('contract', { recordId: 'C-647770', valueTaka: '7909334.25' });
    const groups = publishedFields({ records: [a, b], office: null, firm: null, estimateTaka: null, contractTaka: '15818668.5', fiscalYear: null });
    const money = groups.find((g) => g.key === 'money')?.fields ?? [];
    expect(money.filter((f) => f.key === 'contractValue')).toEqual([
      { key: 'contractValue', value: { type: 'taka', taka: 7909334.25 }, recordId: 'C-573420' },
      { key: 'contractValue', value: { type: 'taka', taka: 7909334.25 }, recordId: 'C-647770' },
    ]);
    expect(money.find((f) => f.key === 'contractTotal')).toEqual({ key: 'contractTotal', value: { type: 'taka', taka: 15818668.5 }, recordId: null });
  });
});

describe('publishedFields, round 2 (R1) sources', () => {
  const field = (groups: ReturnType<typeof publishedFields>, key: string) => groups.flatMap((g) => g.fields).find((f) => f.key === key);
  it('an award outside e-GP: its value in taka, else the dollars as printed, and its firm', () => {
    const wn = record('wb_award', { recordId: 'WN-OP00100015', valueTaka: '4466800', detail: { winners: [{ name: 'Example Builders Ltd' }] } });
    const withTaka = publishedFields({ records: [wn], office: null, firm: null, estimateTaka: null, contractTaka: null, fiscalYear: null });
    expect(field(withTaka, 'contractValue')).toMatchObject({ value: { type: 'taka', taka: 4466800 }, recordId: 'WN-OP00100015' });
    expect(field(withTaka, 'firm')).toMatchObject({ value: { type: 'text', text: 'Example Builders Ltd' } });
    const wc = record('wb_contract', { recordId: 'WC-1878174', detail: { amount_usd: 3130885.61, supplier: 'Example JV' } });
    const inUsd = publishedFields({ records: [wc], office: null, firm: null, estimateTaka: null, contractTaka: null, fiscalYear: null });
    expect(field(inUsd, 'contractValue')).toBeUndefined();
    expect(field(inUsd, 'contractValueUsd')).toMatchObject({ value: { type: 'usd', usd: 3130885.61 } });
  });
  // Independent check of R1: BPPA reports in dollars or euros and World Bank notices in other
  // currencies said "Amount not published".
  it('an award printed in another currency: the amount as printed, in that currency', () => {
    expect(printedAmount({ detail: { amount_usd: 1100000 } })).toEqual({ amount: 1100000, currency: 'USD' });
    expect(printedAmount({ detail: { amount_foreign: 9595, amount_currency: 'EUR' } })).toEqual({ amount: 9595, currency: 'EUR' });
    expect(printedAmount({ detail: { amount_foreign: 9595, amount_currency: 'euro' } })).toBeNull();
    expect(printedAmount({ detail: { amount_usd: 0 } })).toBeNull();
    expect(printedAmount({ detail: {} })).toBeNull();
    const b = record('bppa_award', { recordId: 'B-1', detail: { amount_foreign: 9595, amount_currency: 'EUR' } });
    const groups = publishedFields({ records: [b], office: null, firm: null, estimateTaka: null, contractTaka: null, fiscalYear: null });
    expect(field(groups, 'contractValueUsd')).toMatchObject({ value: { type: 'usd', usd: 9595, currency: 'EUR' }, recordId: 'B-1' });
  });
  it('beside an e-GP contract, the e-GP value stands', () => {
    const c = record('contract', { recordId: 'C-1', valueTaka: '100' });
    const b = record('bppa_award', { recordId: 'B-1', valueTaka: '999' });
    const groups = publishedFields({ records: [c, b], office: null, firm: null, estimateTaka: null, contractTaka: '100', fiscalYear: null });
    expect(groups.flatMap((g) => g.fields).filter((f) => f.key === 'contractValue').map((f) => f.recordId)).toEqual(['C-1']);
  });
  it('an ADP book project: this year\'s allocation, the whole cost; an ECNEC approval\'s cost', () => {
    const g = record('project', { recordId: 'G-x', valueTaka: '100', detail: { total_project_cost_taka: 5000 } });
    const a = record('adp_project', { recordId: 'A-224402300', valueTaka: '300', detail: { project_cost_taka: 6000 } });
    const e = record('ecnec_approval', { recordId: 'E-x', valueTaka: '7000' });
    const groups = publishedFields({ records: [g, a, e], office: null, firm: null, estimateTaka: null, contractTaka: null, fiscalYear: null });
    expect(field(groups, 'allocation')).toMatchObject({ value: { taka: 300 }, recordId: 'A-224402300' });
    expect(field(groups, 'totalCost')).toMatchObject({ value: { taka: 5000 }, recordId: 'G-x' });
    expect(field(groups, 'approvedCost')).toMatchObject({ value: { taka: 7000 }, recordId: 'E-x' });
  });
});
