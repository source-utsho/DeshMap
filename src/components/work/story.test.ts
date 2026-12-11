import { describe, expect, it } from 'vitest';
import type { WorkRecord } from '@/lib/data/works';
import { buildStory, estimateComparable, dhakaToday, type AwardStep, type ContractStep, type PlanStep, type StatusStep, type StoryInput, type TenderStep } from './story';

const NOW = new Date('2026-12-09T06:00:00Z');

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

function work(over: Partial<StoryInput>): StoryInput {
  return {
    stage: 'planned',
    baseStage: 'planned',
    stageAt: null,
    overdue: false,
    statusPublished: false,
    estimateTaka: null,
    contractTaka: null,
    plannedCompletion: null,
    records: [],
    firm: null,
    indicators: [],
    ...over,
  };
}

const steps = (input: StoryInput) => {
  const [plan, tender, award, contract, status] = buildStory(input, NOW) as [PlanStep, TenderStep, AwardStep, ContractStep, StatusStep];
  return { plan, tender, award, contract, status };
};

// The real work of C-520801 (Kapasia): plan → cancelled tender → contract from a re-tender whose
// notice was never collected → completed, late.
const PLAN = record('plan', {
  recordId: 'P-164451',
  valueTaka: '7348446.0',
  valueKind: 'estimate',
  fiscalYear: '2019-20',
  plannedCompletion: '2021-03-14',
  detail: { planned_advertisement: '2020-04-05', planned_signing: '2020-06-17', planned_completion: '2021-03-14' },
});
const TENDER = record('tender', {
  recordId: 'T-449328',
  tenderId: '449328',
  publishedAt: '2020-06-02T11:00:00.000Z',
  closesAt: '2020-06-22T08:00:00.000Z',
  procurementMethod: 'Open Tendering Method (OTM)',
  status: 'Cancelled',
});
const CONTRACT = record('contract', {
  recordId: 'C-520801',
  tenderId: '504641',
  valueTaka: '6279295.770',
  valueKind: 'contract',
  procurementMethod: 'OTM',
  signedAt: '2021-06-17',
  plannedStart: '2021-06-20',
  plannedCompletion: '2022-02-15',
  actualEnd: '2022-06-20',
  status: 'Completed',
  nBids: 5,
  publishedAt: '2021-03-21T04:00:00.000Z',
  detail: {
    advertised_at: '2021-03-21T04:00:00+00:00',
    tenders_sold: 5,
    tenders_responsive: 5,
    contractor: 'progotijvmst',
    notification_of_award_on: '2021-05-23',
    contract_no: 'e-Tender/PEDP4/GZP/KAP/2019-20/W2.00996',
    ecms: { end: '2022-06-20', status: 'Completed' },
  },
});

describe('buildStory', () => {
  it('tells a finished work from plan to completion, with every difference', () => {
    const s = steps(
      work({
        stage: 'completed',
        baseStage: 'completed',
        statusPublished: true,
        estimateTaka: '7348446.0',
        contractTaka: '6279295.770',
        plannedCompletion: '2022-02-15',
        stageAt: '2022-06-20',
        records: [PLAN, TENDER, CONTRACT],
        firm: { firmId: '1100295', name: 'progotijvmst', address: null, nContracts: 1, totalTaka: null, debarred: false },
      }),
    );
    expect(s.plan).toMatchObject({ state: 'done', source: 'egp', amountTaka: 7348446, plannedTender: '2020-04-05', plannedSigning: '2020-06-17' });
    // The contract came from a re-tender whose notice was not collected: the tender step is told
    // from the award page, and the cancelled notice is counted as history, not mixed in.
    expect(s.tender).toMatchObject({
      state: 'done',
      recordId: 'C-520801',
      noticeCaptured: false,
      publishedAt: '2021-03-21T04:00:00+00:00',
      cancelled: false,
      notices: 1,
      cancelledBefore: 1,
      bidsReceived: 5,
      bidsResponsive: 5,
      documentsSold: 5,
    });
    expect(s.award).toMatchObject({ state: 'done', firm: { firmId: '1100295' }, contractTaka: 6279295.77, notifiedAt: '2021-05-23', contracts: 1 });
    expect(s.award.difference).toBeCloseTo(-0.1455, 3);
    expect(s.contract).toMatchObject({ state: 'done', signedAt: '2021-06-17', plannedSigning: '2020-06-17', plannedCompletion: '2022-02-15', contractNo: 'e-Tender/PEDP4/GZP/KAP/2019-20/W2.00996' });
    expect(s.status).toMatchObject({ state: 'done', outcome: 'completed', date: '2022-06-20', plannedCompletion: '2022-02-15', lateDays: 125, source: 'ecms' });
  });

  // Review round 3: C-573420 read "214 bids received, 0 met the conditions" (an LTM placeholder).
  it('does not say no bid met the conditions when a contract was signed (LTM 0)', () => {
    const ltm = { ...CONTRACT, procurementMethod: 'LTM', nBids: 214, detail: { ...CONTRACT.detail, tenders_responsive: 0 } };
    const s = steps(work({ stage: 'completed', baseStage: 'completed', statusPublished: true, records: [PLAN, TENDER, ltm] }));
    expect(s.tender).toMatchObject({ bidsReceived: 214, bidsResponsive: null });
  });

  it('uses the notice the contract came from, and counts the cancelled ones before it', () => {
    const s = steps(
      work({
        stage: 'under_way',
        records: [
          record('tender', { recordId: 'T-1', tenderId: '1', status: 'Cancelled', publishedAt: '2025-01-01T00:00:00Z' }),
          record('tender', { recordId: 'T-2', tenderId: '2', publishedAt: '2025-03-01T00:00:00Z', closesAt: '2025-03-20T00:00:00Z' }),
          record('contract', { recordId: 'C-3', tenderId: '2', nBids: 3, signedAt: '2025-05-01' }),
        ],
      }),
    );
    expect(s.tender).toMatchObject({ recordId: 'T-2', noticeCaptured: true, notices: 2, cancelledBefore: 1, bidsReceived: 3, cancelled: false });
  });

  it('marks what has not happened yet, not as "not published"', () => {
    const s = steps(
      work({
        stage: 'tender_open',
        baseStage: 'tender_open',
        estimateTaka: '328794',
        records: [
          record('plan', { recordId: 'P-1988861', valueTaka: '328794', detail: { planned_advertisement: '2026-10-12' } }),
          record('tender', { recordId: 'T-1367805', publishedAt: '2026-12-09T01:00:00.000Z', closesAt: '2026-12-21T09:00:00.000Z', procurementMethod: 'Open Tendering Method (OTM)' }),
        ],
      }),
    );
    expect(s.tender).toMatchObject({ state: 'done', open: true, stage: 'tender_open', plannedPublish: '2026-10-12' });
    expect([s.award.state, s.contract.state, s.status.state]).toEqual(['not_yet', 'not_yet', 'not_yet']);
    expect(s.status.outcome).toBe('pending');
  });

  it('a closed tender is no longer open, whatever the stage column said an hour ago', () => {
    const s = steps(work({ stage: 'tender_open', records: [record('tender', { closesAt: '2026-12-01T09:00:00.000Z' })] }));
    expect(s.tender).toMatchObject({ open: false, stage: 'tender_closed' });
  });

  it("a tender's own tentative dates are the notice's, apart from the plan's (review round 7, T-1345715)", () => {
    const s = steps(
      work({
        stage: 'tender_closed',
        records: [
          record('plan', { plannedCompletion: '2027-12-10' }),
          record('tender', { closesAt: '2026-11-02T05:00:00Z', plannedStart: '2027-01-20', plannedCompletion: '2028-01-20' }),
        ],
      }),
    );
    expect(s.tender).toMatchObject({ noticeStart: '2027-01-20', noticeCompletion: '2028-01-20' });
    // with a contract, the contract step gives the dates
    const signed = steps(work({ stage: 'under_way', records: [record('tender', { tenderId: '9', plannedCompletion: '2028-01-20' }), record('contract', { tenderId: '9', signedAt: '2027-01-01' })] }));
    expect(signed.tender).toMatchObject({ noticeStart: null, noticeCompletion: null });
  });

  it('a cancelled tender: what follows will not happen', () => {
    const s = steps(
      work({
        stage: 'cancelled',
        stageAt: null,
        records: [record('plan'), record('tender', { recordId: 'T-1', status: 'Cancelled', closesAt: '2026-01-01T00:00:00Z' }), record('tender', { recordId: 'T-2', status: 'Cancelled', publishedAt: '2026-02-01T00:00:00Z' })],
      }),
    );
    expect(s.tender).toMatchObject({ cancelled: true, stage: 'cancelled', notices: 2, cancelledBefore: 1, recordId: 'T-2' });
    expect([s.award.state, s.contract.state]).toEqual(['skipped', 'skipped']);
    expect(s.status).toMatchObject({ state: 'done', outcome: 'cancelled', date: null });
  });

  it('says a step is missing when a later one exists but this one was not published', () => {
    const s = steps(
      work({
        stage: 'under_way',
        baseStage: 'under_way',
        plannedCompletion: '2027-06-30',
        contractTaka: '1000000',
        records: [record('contract', { recordId: 'C-9', valueTaka: '1000000', plannedCompletion: '2027-06-30' })],
      }),
    );
    expect(s.plan.state).toBe('missing');
    // No notice, no advertised date, no method, no bid count: nothing about the tender is known.
    expect(s.tender).toMatchObject({ state: 'missing', noticeCaptured: false });
    expect(s.award).toMatchObject({ state: 'done', estimateTaka: null, difference: null });
    expect(s.contract.state).toBe('missing'); // signed date not published
    expect(s.status).toMatchObject({ state: 'not_yet', outcome: 'under_way', daysPast: -203 });
  });

  it('the tender from the award page when its notice was never collected', () => {
    const s = steps(
      work({
        stage: 'under_way',
        records: [record('contract', { procurementMethod: 'LTM', nBids: 1, signedAt: '2026-05-01', detail: { advertised_at: '2026-03-01T04:00:00+00:00' } })],
      }),
    );
    expect(s.tender).toMatchObject({ state: 'done', noticeCaptured: false, method: 'LTM', bidsReceived: 1, publishedAt: '2026-03-01T04:00:00+00:00' });
  });

  it('overdue: due date and days past from the indicator, freshly counted', () => {
    const s = steps(
      work({
        stage: 'overdue',
        baseStage: 'under_way',
        overdue: true,
        statusPublished: true,
        plannedCompletion: '2026-03-02',
        records: [record('contract', { signedAt: '2025-01-01', detail: { ecms: { status: 'Ongoing' } } })],
        indicators: [{ code: 'overdue', recordId: 'C-1', detail: { due: '2026-03-02', days_past: 280, status_source: 'ecms' } }],
      }),
    );
    expect(s.status).toMatchObject({ state: 'done', outcome: 'overdue', date: '2026-03-02', daysPast: 282, source: 'ecms' });
  });

  it('completion not published: past the planned finish and nothing current says', () => {
    const s = steps(work({ stage: 'completion_unpublished', baseStage: 'under_way', plannedCompletion: '2024-06-30', records: [record('contract', { signedAt: '2023-07-01' })] }));
    expect(s.status).toMatchObject({ state: 'missing', outcome: 'unpublished', stage: 'completion_unpublished', daysPast: 892 });
  });

  // Review round 3: C-573420's own contract says Completed, its pair says nothing.
  it('completion not published on two contracts, one of which says finished: says how many', () => {
    const records = [
      record('contract', { recordId: 'C-647770', signedAt: '2019-06-01', status: null }),
      record('contract', { recordId: 'C-573420', signedAt: '2020-11-19', status: 'Completed', detail: { ecms: { status: 'Completed' } } }),
    ];
    const s = steps(work({ stage: 'completion_unpublished', baseStage: 'under_way', plannedCompletion: '2021-06-30', records }));
    expect(s.status).toMatchObject({ outcome: 'unpublished', contractsDone: { done: 1, of: 2 } });
    const one = steps(work({ stage: 'completion_unpublished', baseStage: 'under_way', plannedCompletion: '2021-06-30', records: [records[0]] }));
    expect(one.status).not.toHaveProperty('contractsDone');
  });

  // Review round 3: L-026ad80bb314, "বাস্তবায়নাধীন" in FY 2017-18 with no usable date.
  it("an undated council line 'under way' with nothing later: says what the council printed", () => {
    const local = record('local_work', { recordId: 'L-026ad80bb314', status: 'বাস্তবায়নাধীন' });
    const s = steps(work({ stage: 'completion_unpublished', baseStage: 'under_way', plannedCompletion: null, records: [local] }));
    expect(s.status).toMatchObject({ state: 'missing', outcome: 'unpublished', councilUndated: true, source: 'portal' });
  });

  it('ongoing when a current status source says so', () => {
    const s = steps(work({ stage: 'under_way', statusPublished: true, plannedCompletion: '2027-01-08', records: [record('contract', { signedAt: '2026-01-01', detail: { ecms: { status: 'Ongoing' } } })] }));
    expect(s.status).toMatchObject({ outcome: 'ongoing', source: 'ecms', daysPast: -30 });
  });

  it('a terminated contract', () => {
    const s = steps(work({ stage: 'cancelled', records: [record('tender', { recordId: 'T-1045230', status: 'Contract Terminated' }), record('contract', { recordId: 'C-201008', signedAt: '2024-01-01' })] }));
    expect(s.tender.cancelled).toBe(false);
    expect(s.status.outcome).toBe('terminated');
    // the notice that says so is the source, not the contract, which has no status (review round 7)
    expect(s.status.recordId).toBe('T-1045230');
  });

  it('several contracts: their values add up, the latest gives the dates', () => {
    const s = steps(
      work({
        stage: 'under_way',
        estimateTaka: '300',
        records: [
          record('plan', { valueTaka: '300' }),
          record('contract', { recordId: 'C-1', tenderId: '7', valueTaka: '100', signedAt: '2026-01-01', publishedAt: '2025-12-01T00:00:00Z' }),
          record('contract', { recordId: 'C-2', tenderId: '7', valueTaka: '150', signedAt: '2026-02-01', publishedAt: '2026-01-01T00:00:00Z' }),
        ],
      }),
    );
    expect(s.award).toMatchObject({ contracts: 2, contractTaka: 250, recordId: 'C-2' });
    // two lots of one tender: their sum is the package's price
    expect(s.award.difference).toBeCloseTo(-1 / 6);
    expect(s.contract.signedAt).toBe('2026-02-01');
  });

  it('contracts of two tenders against one plan line are not set against its estimate (review round 1, C-451713)', () => {
    const input = work({
      stage: 'under_way',
      estimateTaka: '3149416',
      contractTaka: '6240362',
      records: [
        record('plan', { valueTaka: '3149416' }),
        record('contract', { recordId: 'C-523528', tenderId: '1', valueTaka: '3093300', signedAt: '2021-06-10' }),
        record('contract', { recordId: 'C-451713', tenderId: '2', valueTaka: '3147062', signedAt: '2022-05-18' }),
      ],
    });
    expect(estimateComparable(input)).toBe(false);
    expect(steps(input).award.difference).toBeNull();
  });

  it('a unit-rate contract is not set against the package estimate (review round 1, C-184350)', () => {
    const rate = work({
      stage: 'under_way',
      estimateTaka: '1200000',
      contractTaka: '4400',
      records: [record('plan', { valueTaka: '1200000', titleEn: 'Procurement of Diet' }), record('contract', { recordId: 'C-184350', valueTaka: '4400' })],
    });
    expect(estimateComparable(rate)).toBe(false);
    expect(steps(rate).award.difference).toBeNull();
    const cheap = work({ ...rate, records: [record('plan', { valueTaka: '1200000', titleEn: 'Supply of chairs' }), record('contract', { valueTaka: '4400' })] });
    expect(estimateComparable(cheap)).toBe(false);
    const normal = work({ ...rate, contractTaka: '1000000', records: [record('plan', { titleEn: 'Supply of chairs' }), record('contract', { valueTaka: '1000000' })] });
    expect(estimateComparable(normal)).toBe(true);
  });

  it('a council work’s one printed end date is not an "on the planned day" (review round 1, L-8d56a9ec002b)', () => {
    const s = steps(
      work({
        stage: 'completed',
        stageAt: '2016-05-31',
        plannedCompletion: '2016-05-31',
        records: [record('local_work', { recordId: 'L-8d56a9ec002b', plannedCompletion: '2016-05-31', actualEnd: '2016-05-31' })],
      }),
    );
    expect(s.status).toMatchObject({ outcome: 'completed', date: '2016-05-31', lateDays: null, source: 'portal' });
  });

  it('a stale plan’s tender is "not seen", not "not yet" (review round 1, P-1193403)', () => {
    expect(steps(work({ stage: 'planned', planStale: true, records: [record('plan')] })).tender).toMatchObject({ state: 'not_yet', stale: true });
    expect(steps(work({ stage: 'planned', records: [record('plan')] })).tender.stale).toBe(false);
  });

  it('an ongoing work is due on the later of its planned finish and its current status’s end (review round 1, C-209108)', () => {
    const s = steps(
      work({
        stage: 'under_way',
        statusPublished: true,
        plannedCompletion: '2026-12-03',
        records: [record('contract', { status: 'Ongoing', plannedCompletion: '2026-12-03', detail: { ecms: { end: '2026-12-31' } } })],
      }),
    );
    expect(s.status).toMatchObject({ outcome: 'ongoing', date: '2026-12-31', plannedCompletion: '2026-12-03' });
  });

  // Review round 2 (9 Dec 2026): C-488316's first contract is Completed, its second has no status;
  // the page said "The official status says the work is ongoing".
  it('"the official status says ongoing" only when a contract says Ongoing', () => {
    const records = [record('contract', { recordId: 'C-555669', status: 'Completed' }), record('contract', { recordId: 'C-488316', status: null })];
    expect(steps(work({ stage: 'under_way', statusPublished: true, plannedCompletion: '2027-12-29', records })).status.outcome).toBe('under_way');
    const ongoing = [record('contract', { recordId: 'C-1', status: 'Completed' }), record('contract', { recordId: 'C-2', status: 'Ongoing' })];
    expect(steps(work({ stage: 'under_way', statusPublished: true, plannedCompletion: '2027-12-29', records: ongoing })).status.outcome).toBe('ongoing');
  });

  // Review round 2: L-00646c91438b (FY 2021-22, no status) read "the status will show once work starts".
  it('a council line with no later news is not "once work starts"', () => {
    const s = steps(work({ stage: 'planned', planStale: 'council', records: [record('local_work', { recordId: 'L-00646c91438b', fiscalYear: '2021-22' })] }));
    expect(s.status).toMatchObject({ outcome: 'no_news', state: 'missing', source: 'portal' });
    expect(steps(work({ stage: 'planned', records: [record('local_work', { recordId: 'L-1' })] })).status.outcome).toBe('pending');
  });

  it('a council work: the allocation, then the portal’s status; e-GP steps not published', () => {
    const s = steps(
      work({
        stage: 'completed',
        baseStage: 'completed',
        stageAt: '2019-10-30',
        records: [record('local_work', { recordId: 'L-a671d4d8e0cd', valueTaka: '120000', valueKind: 'allocation', fiscalYear: '2019-20', status: 'বাস্তবায়িত' })],
      }),
    );
    expect(s.plan).toMatchObject({ state: 'done', source: 'local', amountKind: 'allocation', amountTaka: 120000 });
    expect([s.tender.state, s.award.state, s.contract.state]).toEqual(['missing', 'missing', 'missing']);
    expect(s.status).toMatchObject({ outcome: 'completed', date: '2019-10-30', source: 'portal' });
  });

  it('an ADP project: allocation and the whole cost', () => {
    const s = steps(
      work({
        stage: 'under_way',
        records: [record('project', { recordId: 'G-x', valueTaka: '90600000', detail: { total_project_cost_taka: 475784000 }, plannedCompletion: '2028-12-31' })],
      }),
    );
    expect(s.plan).toMatchObject({ source: 'project', amountTaka: 90600000, totalCostTaka: 475784000, plannedCompletion: '2028-12-31' });
  });

  it('round 2, R1: a World Bank award with no e-GP contract is the contract step', () => {
    const s = steps(
      work({
        stage: 'under_way',
        records: [record('wb_contract', { recordId: 'WC-1878174', signedAt: '2025-06-25', detail: { amount_usd: 3130885.61, supplier: 'Example JV' } })],
      }),
    );
    expect(s.contract).toMatchObject({ state: 'done', recordId: 'WC-1878174' });
  });

  it('round 2, R1: approvals, relief orders and agency lists name their source', () => {
    const approval = steps(work({ stage: 'planned', records: [record('ecnec_approval', { recordId: 'E-x', valueTaka: '5129200000' })] }));
    // (second independent check of R1: the approved cost is not an allocation)
    expect(approval.plan).toMatchObject({ state: 'done', source: 'approval', amountKind: 'approved', amountTaka: 5129200000 });
    const relief = steps(work({ stage: 'planned', records: [record('relief_order', { recordId: 'R-286' })] }));
    expect(relief.plan).toMatchObject({ state: 'done', source: 'order' });
    const listed = steps(work({ stage: 'under_way', records: [record('agency_project', { recordId: 'AP-0123456789ab', status: 'ongoing' })] }));
    expect(listed.plan).toMatchObject({ state: 'done', source: 'listed' });
    const adp = steps(work({ stage: 'under_way', records: [record('adp_project', { recordId: 'A-224402300', valueTaka: '200000000', detail: { project_cost_taka: 900000000 } })] }));
    expect(adp.plan).toMatchObject({ source: 'project', amountTaka: 200000000, totalCostTaka: 900000000 });
  });

  // Independent check of R1 (11 Dec 2026): an old approval or relief notice said "The council's list
  // gives no status … Source: the council's website"; BN-2756's story said "The firm's name is not
  // published" above "The firm that won: …".
  it('an approval or an order with no later news is not a council\'s list', () => {
    for (const [kind, recordId] of [['ecnec_approval', 'E-x'], ['relief_order', 'R-286'], ['relief_local', 'DL-476']] as const) {
      const s = steps(work({ stage: 'planned', planStale: 'council', records: [record(kind, { recordId })] }));
      expect(s.status, recordId).toMatchObject({ outcome: 'no_news_order', state: 'missing', source: null });
    }
    const council = steps(work({ stage: 'planned', planStale: 'council', records: [record('local_work', { recordId: 'L-1', fiscalYear: '2021-22' })] }));
    expect(council.status).toMatchObject({ outcome: 'no_news', source: 'portal' });
  });

  it('an outside award names the firm it printed as winner', () => {
    const s = steps(work({ stage: 'under_way', records: [record('bppa_noa', { recordId: 'BN-2756', detail: { winner: 'Example Systems Limited' } })] }));
    expect(s.award).toMatchObject({ state: 'done', contractor: 'Example Systems Limited' });
    const wn = steps(work({ stage: 'under_way', records: [record('wb_award', { recordId: 'WN-1', detail: { winners: [{ name: 'Example Builders Ltd' }] } })] }));
    expect(wn.award).toMatchObject({ contractor: 'Example Builders Ltd' });
  });

  it('a plan alone: the tender is still to come', () => {
    const s = steps(work({ stage: 'planned', records: [record('plan')] }));
    expect(s.tender.state).toBe('not_yet');
    expect(s.status.outcome).toBe('pending');
  });
});

describe('dhakaToday', () => {
  it('is the Dhaka date, six hours ahead of UTC', () => {
    expect(dhakaToday(new Date('2026-12-09T17:59:00Z'))).toBe('2026-12-09');
    expect(dhakaToday(new Date('2026-12-09T18:00:00Z'))).toBe('2026-12-10');
  });
});
