// The story of one work (docs/SPEC.md §3 "Story timeline"): planned → tender → award → contract →
// status, built from the work's member records. Pure and isomorphic: it returns facts, not words,
// so the rules are tested here and the words live in src/lib/i18n (work namespace).
//
// A step is one of:
//   done     — the source published it;
//   missing  — it must have happened (a later step exists) or should be known, but nothing published says so;
//   not_yet  — it has not happened yet (a tender still open has no award);
//   skipped  — it will not happen (a cancelled tender has no contract).

import type { WorkFull, WorkRecord } from '@/lib/data/works';
import { awardFirm } from './fields';
import type { StageKey } from '@/lib/i18n/glossary';
import { bidsResponsiveKnown, comparableToEstimate, daysBetween, estimateDifference, toNumber } from '@/lib/indicators';

export type StepKey = 'plan' | 'tender' | 'award' | 'contract' | 'status';
export type StepState = 'done' | 'missing' | 'not_yet' | 'skipped';

interface StepBase {
  key: StepKey;
  state: StepState;
  /** The stage whose colour and icon mark the node. */
  stage: StageKey;
  /** The record the facts come from (linked under the step). */
  recordId: string | null;
}

export interface PlanStep extends StepBase {
  key: 'plan';
  /**
   * e-GP annual procurement plan, a council's list of works, or the Annual Development Programme;
   * round 2, R1: an ECNEC approval, a relief allocation order, an agency's or ERD's project list.
   */
  source: 'egp' | 'local' | 'project' | 'approval' | 'order' | 'listed';
  /** The plan's estimate (e-GP), the allocation (council, ADP) or the cost ECNEC approved. */
  amountTaka: number | null;
  amountKind: 'estimate' | 'allocation' | 'approved';
  fiscalYear: string | null;
  plannedTender: string | null;
  plannedSigning: string | null;
  plannedStart: string | null;
  plannedCompletion: string | null;
  /** ADP: what the whole project costs. */
  totalCostTaka: number | null;
}

export interface TenderStep extends StepBase {
  key: 'tender';
  publishedAt: string | null;
  /** When the plan expected the tender to be advertised. */
  plannedPublish: string | null;
  closesAt: string | null;
  /** Closing time not yet passed. */
  open: boolean;
  method: string | null;
  /** How many tender notices this work had (re-tenders after a cancellation count). */
  notices: number;
  /** Of the earlier notices, how many were cancelled. */
  cancelledBefore: number;
  /** The latest notice was cancelled (or the contract terminated, per that notice). */
  cancelled: boolean;
  /** False when no tender notice was collected and the facts come from the award page. */
  noticeCaptured: boolean;
  /**
   * The notice's own tentative start and completion (its lot), before a contract: they can differ
   * from the plan's, and the API's planned completion is the notice's (review round 7, T-1345715).
   */
  noticeStart: string | null;
  noticeCompletion: string | null;
  /** A plan more than two fiscal years old with no tender seen (`work.plan_stale`): not "not yet". */
  stale: boolean;
  bidsReceived: number | null;
  bidsResponsive: number | null;
  documentsSold: number | null;
}

export interface AwardStep extends StepBase {
  key: 'award';
  firm: { firmId: string; name: string } | null;
  /** The contractor as the award page prints it, when the firm is not linked. */
  contractor: string | null;
  contractTaka: number | null;
  estimateTaka: number | null;
  /** (contract − estimate) / estimate; null without both. */
  difference: number | null;
  notifiedAt: string | null;
  contracts: number;
}

export interface ContractStep extends StepBase {
  key: 'contract';
  signedAt: string | null;
  plannedSigning: string | null;
  plannedStart: string | null;
  plannedCompletion: string | null;
  contractNo: string | null;
}

export type StatusOutcome =
  /** finished, with the date the source gives */
  | 'completed'
  /** a status source says it is still going, due date not passed */
  | 'ongoing'
  /** a status source says unfinished and the due date has passed */
  | 'overdue'
  /** past the planned finish, and no source says anything current */
  | 'unpublished'
  /** signed, planned finish still ahead, no status published (yet) */
  | 'under_way'
  | 'cancelled'
  /** a signed contract whose tender notice says "Contract Terminated" */
  | 'terminated'
  /** nothing to report yet: still planned or in tender */
  | 'pending'
  /**
   * a council's line years old or past its own end, whose status the council never published:
   * not "once work starts" (review round 2)
   */
  | 'no_news'
  /**
   * an approval or an allocation order (ECNEC, DDM, a relief office) years old with nothing after
   * it: it is not a council's list, and no council's website is its source (independent check of R1)
   */
  | 'no_news_order';

export interface StatusStep extends StepBase {
  key: 'status';
  outcome: StatusOutcome;
  /** completed: when; cancelled: when (if known); overdue, under way: the due date (the later of the planned completion and a current status's end). */
  date: string | null;
  plannedCompletion: string | null;
  /** completed: days after (+) or before (−) the planned completion. */
  lateDays: number | null;
  /** overdue / unpublished: days since the due date; under_way / ongoing: days left (negative = ahead). */
  daysPast: number | null;
  source: 'ecms' | 'certificate' | 'portal' | 'adp' | null;
  /**
   * unpublished, a work of several contracts: how many of them publish their own completion (the
   * rest publish nothing current). Not "no source says anything" when one says finished (review
   * round 3: 44 works).
   */
  contractsDone?: { done: number; of: number };
  /** unpublished, a council's line: the council printed "being carried out" once, with no date. */
  councilUndated?: boolean;
}

export type StoryStep = PlanStep | TenderStep | AwardStep | ContractStep | StatusStep;

/** What the story needs from a work (WorkFull has it all; tests build smaller ones). */
export type StoryInput = Pick<
  WorkFull,
  'stage' | 'baseStage' | 'stageAt' | 'overdue' | 'statusPublished' | 'estimateTaka' | 'contractTaka' | 'plannedCompletion' | 'records' | 'firm' | 'indicators'
> &
  Partial<Pick<WorkFull, 'planStale'>>;

/**
 * Whether this work's contract value may be set against its plan estimate ("X% more than the
 * estimate"): the rule of `far_from_estimate` (src/lib/indicators comparableToEstimate).
 */
export function estimateComparable(work: Pick<StoryInput, 'estimateTaka' | 'contractTaka' | 'records'>): boolean {
  const contracts = work.records.filter((r) => r.kind === 'contract');
  return comparableToEstimate({
    estimateTaka: toNumber(work.estimateTaka),
    contractTaka: toNumber(work.contractTaka),
    contractTenders: contracts.map((c) => c.tenderId),
    texts: work.records
      .filter((r) => r.kind === 'plan' || r.kind === 'tender' || r.kind === 'contract')
      .map((r) => [r.titleEn, r.description, str(r.detail.package_name)].filter(Boolean).join(' ')),
  });
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const day = (v: string | null | undefined): string | null => (v ? v.slice(0, 10) : null);
const latest = (dates: (string | null)[]): string | null => dates.filter((d): d is string => !!d).sort().at(-1) ?? null;
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** The timestamps of a record in order: when it was published, else signed. */
function recordTime(r: WorkRecord): string {
  return r.publishedAt ?? r.signedAt ?? r.plannedStart ?? '';
}

function isCancelledNotice(r: WorkRecord): boolean {
  return r.status === 'Cancelled' || r.status === 'Contract Terminated';
}

function planStep(work: StoryInput, plan: WorkRecord | undefined, local: WorkRecord | undefined, project: WorkRecord | undefined): PlanStep {
  if (plan) {
    return {
      key: 'plan',
      state: 'done',
      stage: 'planned',
      recordId: plan.recordId,
      source: 'egp',
      amountTaka: toNumber(plan.valueTaka) ?? toNumber(work.estimateTaka),
      amountKind: 'estimate',
      fiscalYear: plan.fiscalYear,
      plannedTender: day(str(plan.detail.planned_advertisement)),
      plannedSigning: day(str(plan.detail.planned_signing)),
      plannedStart: day(plan.plannedStart),
      plannedCompletion: day(plan.plannedCompletion ?? str(plan.detail.planned_completion)),
      totalCostTaka: null,
    };
  }
  const own = local ?? project;
  if (own) {
    const source = local ? (local.kind === 'local_work' ? 'local' : 'order') : project!.kind === 'ecnec_approval' ? 'approval'
      : project!.kind === 'project' || project!.kind === 'adp_project' ? 'project' : 'listed';
    return {
      key: 'plan',
      state: 'done',
      stage: 'planned',
      recordId: own.recordId,
      source,
      amountTaka: toNumber(own.valueTaka),
      // Second independent check of R1: an ECNEC approval's cost read "Allocation Tk 680 crore";
      // the cost a project was approved at is not an allocation.
      amountKind: source === 'approval' ? 'approved' : 'allocation',
      fiscalYear: own.fiscalYear,
      plannedTender: null,
      plannedSigning: null,
      plannedStart: day(own.plannedStart),
      plannedCompletion: day(own.plannedCompletion),
      totalCostTaka: project ? toNumber(project.detail.total_project_cost_taka ?? project.detail.project_cost_taka) : null,
    };
  }
  return {
    key: 'plan',
    state: 'missing',
    stage: 'planned',
    recordId: null,
    source: 'egp',
    amountTaka: null,
    amountKind: 'estimate',
    fiscalYear: null,
    plannedTender: null,
    plannedSigning: null,
    plannedStart: null,
    plannedCompletion: null,
    totalCostTaka: null,
  };
}

/** Before a contract: still to come; after a cancellation: will not happen. */
function beforeContract(stage: StageKey): StepState {
  return stage === 'cancelled' ? 'skipped' : 'not_yet';
}

const OUTSIDE_AWARDS = new Set<string>(['wb_award', 'wb_contract', 'bppa_award', 'bppa_noa', 'aiib_contract', 'mdb_award']);

export function buildStory(work: StoryInput, now: Date = new Date()): StoryStep[] {
  const today = dhakaToday(now);
  const plans = work.records.filter((r) => r.kind === 'plan');
  const tenders = work.records.filter((r) => r.kind === 'tender').sort((a, b) => recordTime(a).localeCompare(recordTime(b)));
  const egpContracts = work.records.filter((r) => r.kind === 'contract');
  // round 2, R1: an award published outside e-GP (World Bank, AIIB, IsDB, BPPA) is the contract step
  // of a work e-GP has no contract for
  const contracts = (egpContracts.length ? egpContracts : work.records.filter((r) => OUTSIDE_AWARDS.has(r.kind)))
    .sort((a, b) => recordTime(a).localeCompare(recordTime(b)));
  const local = work.records.find((r) => r.kind === 'local_work') ?? work.records.find((r) => r.kind === 'relief_order' || r.kind === 'relief_local');
  const project =
    work.records.find((r) => r.kind === 'project') ??
    work.records.find((r) => r.kind === 'adp_project') ??
    work.records.find((r) => r.kind === 'ecnec_approval' || r.kind === 'aid_project' || r.kind === 'agency_project');
  const nonEgp = !plans.length && !tenders.length && !contracts.length && !!(local || project);

  const plan = planStep(work, plans[0], local, project);
  // The contract the dates are read from: the latest signed (the work's anchor when it has one).
  const contract = contracts.at(-1);
  const hasContract = contracts.length > 0;
  const stage = work.stage;

  /* tender */
  // The notice the contract came from: same tender id. When a contract exists but its notice was
  // not collected (a re-tender after a cancelled one, e.g. C-520801 after T-449328), the notices
  // we have are history: the tender step is told from the award page, the old notices are counted.
  const ownNotice = contract?.tenderId ? tenders.find((r) => r.tenderId === contract.tenderId) : undefined;
  const notice = hasContract ? (ownNotice ?? (contract?.tenderId ? undefined : tenders.at(-1))) : tenders.at(-1);
  const fromAward = contract?.detail ?? {};
  const bidsReceived = contract?.nBids ?? toNumber(fromAward.tenders_received) ?? null;
  const bids = {
    bidsReceived,
    // a 0 beside a signed contract is e-GP's placeholder, not "none met the conditions"
    bidsResponsive: bidsResponsiveKnown(bidsReceived, toNumber(fromAward.tenders_responsive), hasContract),
    documentsSold: toNumber(fromAward.tenders_sold),
  };
  let tender: TenderStep;
  if (notice) {
    const cancelled = isCancelledNotice(notice) && !hasContract;
    const closes = notice.closesAt;
    tender = {
      key: 'tender',
      state: 'done',
      stage: cancelled ? 'cancelled' : closes && closes > now.toISOString() ? 'tender_open' : 'tender_closed',
      recordId: notice.recordId,
      publishedAt: notice.publishedAt,
      plannedPublish: plan.plannedTender,
      closesAt: closes,
      open: !cancelled && !!closes && closes > now.toISOString(),
      method: notice.procurementMethod ?? contract?.procurementMethod ?? null,
      notices: tenders.length,
      cancelledBefore: tenders.filter((r) => r !== notice && isCancelledNotice(r) && recordTime(r) <= recordTime(notice)).length,
      cancelled,
      noticeCaptured: true,
      noticeStart: hasContract ? null : day(notice.plannedStart),
      noticeCompletion: hasContract ? null : day(notice.plannedCompletion),
      stale: false,
      ...bids,
    };
  } else if (hasContract) {
    // e-GP lists the contract but the tender notice was never collected: the award page still says
    // when the tender was advertised, how, and how many bids came in.
    const advertised = str(fromAward.advertised_at);
    const known = !!(advertised || contract?.procurementMethod || bidsReceived !== null);
    tender = {
      key: 'tender',
      state: known ? 'done' : 'missing',
      stage: 'tender_closed',
      recordId: known ? (contract?.recordId ?? null) : null,
      publishedAt: advertised,
      plannedPublish: plan.plannedTender,
      closesAt: null,
      open: false,
      method: contract?.procurementMethod ?? null,
      notices: tenders.length,
      cancelledBefore: tenders.filter(isCancelledNotice).length,
      cancelled: false,
      noticeCaptured: false,
      noticeStart: null,
      noticeCompletion: null,
      stale: false,
      ...bids,
    };
  } else {
    tender = {
      key: 'tender',
      state: nonEgp ? 'missing' : stage === 'planned' ? 'not_yet' : 'missing',
      stage: 'tender_open',
      recordId: null,
      publishedAt: null,
      plannedPublish: plan.plannedTender,
      closesAt: null,
      open: false,
      method: null,
      notices: 0,
      cancelledBefore: 0,
      cancelled: false,
      noticeCaptured: false,
      noticeStart: null,
      noticeCompletion: null,
      stale: stage === 'planned' && !!work.planStale,
      ...bids,
    };
  }

  /* award */
  const estimate = toNumber(work.estimateTaka) ?? (plan.amountKind === 'estimate' ? plan.amountTaka : null);
  const contractTaka = toNumber(work.contractTaka) ?? (hasContract ? contracts.reduce((s, c) => s + (toNumber(c.valueTaka) ?? 0), 0) || null : null);
  const award: AwardStep = hasContract
    ? {
        key: 'award',
        state: 'done',
        stage: 'under_way',
        recordId: contract!.recordId,
        firm: work.firm ? { firmId: work.firm.firmId, name: work.firm.name } : null,
        // (an outside award names its winner as `winner` or `winners[]` too: independent check of R1,
        // BN-2756's story said "The firm's name is not published" above "The firm that won: …")
        contractor: work.firm ? null : (str(fromAward.contractor) ?? str(fromAward.supplier) ?? contracts.map((c) => awardFirm(c)).find((n) => n) ?? null),
        contractTaka,
        estimateTaka: estimate,
        // Not across two tenders' contracts, not for a rate or hire contract (estimateComparable).
        difference: estimateComparable({ estimateTaka: work.estimateTaka, contractTaka: contractTaka === null ? null : String(contractTaka), records: work.records })
          ? estimateDifference(estimate, contractTaka)
          : null,
        notifiedAt: day(str(fromAward.notification_of_award_on)),
        contracts: contracts.length,
      }
    : {
        key: 'award',
        state: nonEgp || ['under_way', 'completed', 'overdue', 'completion_unpublished'].includes(stage) ? 'missing' : beforeContract(stage),
        stage: 'under_way',
        recordId: null,
        firm: null,
        contractor: null,
        contractTaka: null,
        estimateTaka: estimate,
        difference: null,
        notifiedAt: null,
        contracts: 0,
      };

  /* contract */
  const contractStep: ContractStep = hasContract
    ? {
        key: 'contract',
        state: contract!.signedAt ? 'done' : 'missing',
        stage: 'under_way',
        recordId: contract!.recordId,
        signedAt: contract!.signedAt,
        plannedSigning: plan.plannedSigning,
        plannedStart: day(contract!.plannedStart ?? str(contract!.detail.planned_start)),
        plannedCompletion: day(contract!.plannedCompletion ?? str(contract!.detail.planned_completion)),
        contractNo: str(contract!.detail.contract_no),
      }
    : {
        key: 'contract',
        state: award.state,
        stage: 'under_way',
        recordId: null,
        signedAt: null,
        plannedSigning: plan.plannedSigning,
        plannedStart: null,
        plannedCompletion: null,
        contractNo: null,
      };

  /* status */
  const status = statusStep(work, { contracts, contract, local, project, plan, today, contractStep });

  return [plan, tender, award, contractStep, status];
}

function statusSourceOf(contract: WorkRecord | undefined, local: WorkRecord | undefined, project: WorkRecord | undefined): StatusStep['source'] {
  if (contract) {
    if (obj(contract.detail.ecms)) return 'ecms';
    if (obj(contract.detail.experience_certificate)) return 'certificate';
    return null;
  }
  if (local) return 'portal';
  if (project) return 'adp';
  return null;
}

function statusStep(
  work: StoryInput,
  ctx: {
    contracts: WorkRecord[];
    contract: WorkRecord | undefined;
    local: WorkRecord | undefined;
    project: WorkRecord | undefined;
    plan: PlanStep;
    today: string;
    contractStep: ContractStep;
  },
): StatusStep {
  const { contracts, contract, local, project, plan, today, contractStep } = ctx;
  const planned = day(work.plannedCompletion) ?? contractStep.plannedCompletion ?? plan.plannedCompletion;
  const base = { key: 'status' as const, recordId: contract?.recordId ?? local?.recordId ?? project?.recordId ?? null, plannedCompletion: planned };
  const source = statusSourceOf(contract, local, project);

  switch (work.stage) {
    case 'completed': {
      const ends = contracts.map((c) => c.actualEnd ?? day(str(obj(c.detail.ecms)?.end)));
      const date = latest(ends) ?? day(local?.actualEnd ?? null) ?? day(work.stageAt);
      return {
        ...base,
        state: 'done',
        stage: 'completed',
        outcome: 'completed',
        date,
        // A council's website prints one end date, which the build keeps as both the planned and
        // the actual end: comparing them would invent "on the planned day" (review round 1).
        lateDays: date && planned && !(local && !contract) ? daysBetween(planned, date) : null,
        daysPast: null,
        source,
      };
    }
    case 'overdue': {
      const indicator = work.indicators.find((i) => i.code === 'overdue');
      const due = day(str(indicator?.detail.due)) ?? planned;
      return {
        ...base,
        state: 'done',
        stage: 'overdue',
        outcome: 'overdue',
        date: due,
        lateDays: null,
        daysPast: due ? daysBetween(due, today) : null,
        source: (str(indicator?.detail.status_source) as StatusStep['source']) ?? source,
      };
    }
    case 'completion_unpublished': {
      const done = contracts.filter(publishesCompletion).length;
      const councilUndated = !contract && !!local && local.status === 'বাস্তবায়নাধীন' && !planned;
      return {
        ...base,
        state: 'missing',
        stage: 'completion_unpublished',
        outcome: 'unpublished',
        date: null,
        lateDays: null,
        daysPast: planned ? daysBetween(planned, today) : null,
        source: councilUndated ? 'portal' : null,
        ...(contracts.length > 1 && done > 0 ? { contractsDone: { done, of: contracts.length } } : {}),
        ...(councilUndated ? { councilUndated } : {}),
      };
    }
    case 'under_way': {
      // With a current status, the end that status prints counts when it is later (an extension):
      // the same due date as the overdue rule (etl.work_overdue; review round 1, 9 Dec 2026).
      const statusEnd = work.statusPublished ? latest(contracts.filter((c) => c.status === 'Ongoing').map((c) => day(str(obj(c.detail.ecms)?.end)))) : null;
      const due = latest([planned, statusEnd]);
      // "The official status says ongoing" only when an Ongoing line (or the council's "under way")
      // says so: a completed contract beside one with no status says nothing about the other
      // (review round 2: 44 works).
      const saysOngoing = (c: WorkRecord) => c.status === 'Ongoing' || str(obj(c.detail.ecms)?.status) === 'Ongoing' || str(obj(c.detail.experience_certificate)?.status) === 'Ongoing';
      const ongoing = work.statusPublished && (contracts.length ? contracts.some(saysOngoing) : !!local || !!project);
      return {
        ...base,
        state: 'not_yet',
        stage: 'under_way',
        outcome: ongoing ? 'ongoing' : 'under_way',
        date: due,
        lateDays: null,
        daysPast: due ? daysBetween(due, today) : null,
        source: work.statusPublished ? source : null,
      };
    }
    case 'cancelled': {
      // The record that says so: the latest notice printed "Cancelled" or "Contract Terminated"
      // (review round 7: "The contract was terminated" cited Contract C-201008, which has no
      // status; tender T-1045230's notice says it).
      const notice = work.records
        .filter((r) => r.kind === 'tender' && isCancelledNotice(r))
        .sort((a, b) => recordTime(b).localeCompare(recordTime(a)))[0];
      return {
        ...base,
        recordId: notice?.recordId ?? base.recordId,
        state: 'done',
        stage: 'cancelled',
        outcome: contracts.length ? 'terminated' : 'cancelled',
        date: day(work.stageAt),
        lateDays: null,
        daysPast: null,
        source: null,
      };
    }
    default:
      if (work.stage === 'planned' && work.planStale === 'council') {
        const council = work.records.some((r) => r.kind === 'local_work');
        return {
          ...base,
          state: 'missing',
          stage: work.stage,
          outcome: council ? 'no_news' : 'no_news_order',
          date: null,
          lateDays: null,
          daysPast: null,
          source: council ? 'portal' : null,
        };
      }
      return { ...base, state: 'not_yet', stage: work.stage, outcome: 'pending', date: null, lateDays: null, daysPast: null, source: null };
  }
}

/** A contract record that publishes its own completion (record status, eCMS line or certificate). */
function publishesCompletion(c: WorkRecord): boolean {
  return c.status === 'Completed' || str(obj(c.detail.ecms)?.status) === 'Completed' || str(obj(c.detail.experience_certificate)?.status) === 'Completed';
}

/** Today in Dhaka, "YYYY-MM-DD" (UTC+6, no daylight saving). */
export function dhakaToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);
}
