// One DeshMap work → one OCDS 1.1 release (docs/SPEC.md §12; the mapping is explained on /data).
//
// A work is one contracting process: its plan package, the tender notice(s) for it and the
// contract(s) signed. DeshMap rebuilds its data every night from the source pages and keeps no
// history, so each work is published as one release holding everything known about it now, with an
// id that changes when its content does (./rules.ts releaseId). Releases carry no DeshMap URL, so
// the nightly bulk file is the same wherever it is served; the package around them names the site.
//
// Local council works and ADP projects are budget lines, not contracting processes: they are in
// the JSON API, not in OCDS (buildRelease returns null). So are the round-2 sources that are not
// contracts (ADP books, ECNEC approvals, ERD aid projects, relief orders, agency lists). The awards
// published outside e-GP (World Bank, AIIB, IsDB, BPPA) are: beside an e-GP process each is one more
// award document naming its source; alone they are the release's awards and contracts.

import { isWorkType, workTypeLabel } from '../i18n/glossary';
import {
  cleanUrl,
  compact,
  contractCompleted,
  contractState,
  latestDate,
  locationGroups,
  locationOf,
  money,
  ocdsDateTime,
  ocidFor,
  procurementCategory,
  procurementMethod,
  releaseId,
  rootRecordId,
  tenderStatus,
  WORK_TYPE_SCHEME,
} from './rules';
import type {
  OcdsAward,
  OcdsContract,
  OcdsDocument,
  OcdsItem,
  OcdsMilestone,
  OcdsOrganizationRef,
  OcdsParty,
  OcdsRecord,
  OcdsRelease,
  OcdsReleasePackage,
  OcdsTender,
  OcdsWork,
} from './types';
import { LOCATION_EXTENSION_URL } from './extension';

export interface BuildContext {
  /** Today in Dhaka, "YYYY-MM-DD": decides whether a planned completion has passed. */
  today: string;
  /** The release date when nothing in the work is dated (an ISO date-time; the build time of `pub`). */
  fallbackDate: string;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const byDate = (a: string | null, b: string | null) => (a ?? '').localeCompare(b ?? '');

/** The source page of a record as an OCDS document. Only a tender notice is dated: a contract record's
 *  `published_at` is its tender's advertisement, not the award page's own date. */
function documentOf(r: OcdsRecord, documentType: string, title: string): OcdsDocument | null {
  const url = cleanUrl(r.sourceUrl);
  if (!url) return null;
  const datePublished = r.kind === 'tender' ? (ocdsDateTime(r.publishedAt) ?? undefined) : undefined;
  return { id: r.recordId, documentType, title, url, datePublished, format: 'text/html', language: 'en' };
}

function contactOf(r: OcdsRecord | undefined): OcdsParty['contactPoint'] {
  if (!r) return undefined;
  const name = [str(r.officialName), str(r.officialDesignation)].filter(Boolean).join(', ');
  return { name: name || undefined, email: str(r.officialEmail) ?? undefined, telephone: str(r.officialPhone) ?? undefined };
}

/** The round-2 kinds that publish an award or contract outside e-GP (etl.kind_family 'award'). */
const AWARD_KINDS = new Set<string>(['wb_award', 'wb_contract', 'bppa_award', 'bppa_noa', 'aiib_contract', 'mdb_award']);
/** Their source, as a document title. */
const AWARD_SOURCE: Record<string, string> = {
  contract: 'Contract award on e-GP',
  wb_award: 'World Bank contract award notice',
  wb_contract: 'World Bank contract data (prior-reviewed contracts)',
  bppa_award: 'Contract award report on the BPPA website',
  bppa_noa: 'Award notice on the BPPA website',
  aiib_contract: 'AIIB list of contracts financed in Bangladesh',
  mdb_award: 'AIIB / IsDB contract award notice',
};

/** A contract's value: taka where the source gives taka, else the US dollars or other currency it prints (never converted). */
function valueOf(c: OcdsRecord): ReturnType<typeof money> {
  const taka = money(c.valueTaka);
  if (taka) return taka;
  const usd = num(c.detail.amount_usd);
  if (usd !== null && usd >= 0) return { amount: usd, currency: 'USD' };
  const other = num(c.detail.amount_foreign);
  const currency = typeof c.detail.amount_currency === 'string' ? c.detail.amount_currency : '';
  return other !== null && other >= 0 && /^[A-Z]{3}$/.test(currency) ? { amount: other, currency } : null;
}

/** The release of one work, or null when the work has no e-GP record (a council work, an ADP project). */
/** tender.statusDetails of a stale plan (`work.plan_stale`). */
export const STALE_PLAN_DETAILS = 'Planned more than two fiscal years ago; no tender for it has been seen since.';

export function buildRelease(work: OcdsWork, ctx: BuildContext): OcdsRelease | null {
  const egpOnly = work.records.filter((r) => r.kind === 'plan' || r.kind === 'tender' || r.kind === 'contract');
  const outside = work.records.filter((r) => AWARD_KINDS.has(r.kind)).sort((a, b) => a.recordId.localeCompare(b.recordId));
  if (egpOnly.length === 0 && outside.length === 0) return null;
  // the records the release is made of: e-GP's, else the awards published elsewhere
  const egp = egpOnly.length > 0 ? egpOnly : outside;
  const plans = egp.filter((r) => r.kind === 'plan');
  const tenders = egp.filter((r) => r.kind === 'tender').sort((a, b) => byDate(a.publishedAt, b.publishedAt) || a.recordId.localeCompare(b.recordId));
  const contracts = egp
    .filter((r) => r.kind === 'contract' || AWARD_KINDS.has(r.kind))
    .sort((a, b) => byDate(a.signedAt, b.signedAt) || a.recordId.localeCompare(b.recordId));
  const plan = plans[0];
  const tender = tenders[tenders.length - 1];
  const first = tender ?? plan ?? contracts[0];

  const recordIds = work.records.map((r) => r.recordId);
  const root = rootRecordId(work.workId, recordIds) ?? `W${work.workId}`;
  const ocid = ocidFor(work.workId, recordIds);
  const title = str(work.titleEn) ?? str(tender?.titleEn) ?? str(plan?.titleEn) ?? str(contracts[0]?.titleEn) ?? str(work.titleBn);

  /* parties: the buying office, and the firm of each contract */
  const parties = new Map<string, OcdsParty>();
  const office = work.officeId ? work.offices[work.officeId] : undefined;
  let buyer: OcdsOrganizationRef | undefined;
  if (office) {
    buyer = { id: `office-${office.officeId}`, name: office.name };
    parties.set(buyer.id, {
      ...buyer,
      address: { streetAddress: str(first.officeAddress) ?? str(office.address) ?? undefined, region: office.districtNameEn ? `${office.districtNameEn} District` : undefined, countryName: 'Bangladesh' },
      contactPoint: contactOf(tender ?? plan ?? contracts.find((c) => c.officialName)),
      roles: ['buyer', 'procuringEntity'],
    });
  }
  const supplierOf = (c: OcdsRecord): OcdsOrganizationRef | null => {
    const firm = c.firmId ? work.firms[c.firmId] : undefined;
    const winners = Array.isArray(c.detail.winners) ? (c.detail.winners as Record<string, unknown>[]) : [];
    const name = str(firm?.name) ?? str(c.detail.contractor) ?? str(c.detail.supplier) ?? str(c.detail.winner) ?? str(winners[0]?.name);
    if (!name) return null;
    const ref = { id: firm ? `firm-${firm.firmId}` : `supplier-${c.recordId}`, name };
    const known = parties.get(ref.id);
    if (known) {
      for (const role of ['supplier', 'tenderer']) if (!known.roles.includes(role)) known.roles.push(role);
    } else {
      parties.set(ref.id, { ...ref, address: { streetAddress: str(firm?.address) ?? str(c.detail.contractor_address) ?? undefined }, roles: ['supplier', 'tenderer'] });
    }
    return ref;
  };

  /* items: one per precision of the work's places, each with its location */
  const workType = isWorkType(work.workType) ? work.workType : 'other';
  const classification = { scheme: WORK_TYPE_SCHEME, id: workType, description: workTypeLabel(workType, 'en') };
  const groups = locationGroups(work.places);
  const items: OcdsItem[] = (groups.length ? groups : [[]]).map((group, i) => ({
    id: String(i + 1),
    description: title ?? undefined,
    classification,
    deliveryLocation: locationOf(group) ?? undefined,
  }));
  const lots = Array.isArray(plan?.detail.lots) ? (plan.detail.lots as Record<string, unknown>[]) : [];
  if (items.length === 1 && lots.length === 1 && num(lots[0].quantity) !== null && str(lots[0].unit)) {
    items[0].quantity = num(lots[0].quantity)!;
    items[0].unit = { name: str(lots[0].unit)! };
  }

  /* awards and contracts: one of each per contract record */
  const awards: OcdsAward[] = [];
  const contractsOut: OcdsContract[] = [];
  let terminatedEarly = false;
  let implementation = false;
  for (const c of contracts) {
    const awardID = `${c.recordId}-award`;
    const supplier = supplierOf(c);
    const period = { startDate: ocdsDateTime(c.plannedStart) ?? undefined, endDate: ocdsDateTime(c.plannedCompletion) ?? undefined };
    const value = valueOf(c) ?? undefined;
    awards.push({
      id: awardID,
      title: str(c.titleEn) ?? title ?? undefined,
      status: 'active',
      date: ocdsDateTime(c.detail.notification_of_award_on) ?? undefined,
      value,
      suppliers: supplier ? [supplier] : undefined,
      contractPeriod: period,
    });
    const state = contractState(
      { completed: contractCompleted(c.status, c.detail), plannedCompletion: c.plannedCompletion, actualEnd: c.actualEnd },
      { stage: work.stage, overdue: work.overdue, statusPublished: work.statusPublished },
      ctx.today,
    );
    terminatedEarly ||= state.terminatedEarly;
    implementation ||= state.milestone === 'met' || state.milestone === 'notMet' || (state.milestone === 'scheduled' && work.statusPublished);
    const milestone: OcdsMilestone = {
      id: 'completion',
      title: 'Completion of the work',
      type: 'delivery',
      dueDate: ocdsDateTime(c.plannedCompletion) ?? undefined,
      status: state.milestone ?? undefined,
      dateMet: state.milestone === 'met' ? (ocdsDateTime(c.actualEnd) ?? undefined) : undefined,
      description: state.terminatedEarly
        ? 'The latest tender notice on e-GP says the contract was terminated.'
        : state.milestone === null
          ? c.kind === 'contract'
            ? 'Completion not published: no current status from e-GP says whether the work is finished.'
            : 'Completion not published: the source of this award publishes no status.'
          : undefined,
    };
    const doc = documentOf(c, 'awardNotice', AWARD_SOURCE[c.kind] ?? 'Contract award');
    contractsOut.push({
      id: c.recordId,
      awardID,
      title: str(c.titleEn) ?? title ?? undefined,
      description: str(c.detail.contract_description) ?? undefined,
      status: state.status ?? undefined,
      period,
      value,
      dateSigned: ocdsDateTime(c.signedAt) ?? undefined,
      documents: doc ? [doc] : undefined,
      milestones: [milestone],
    });
  }

  /* tender: the e-GP tender (or, before one, the planned package) */
  const egpTenderId = tender?.tenderId ?? contracts.find((c) => c.tenderId)?.tenderId ?? null;
  const methodText = str(tender?.procurementMethod) ?? str(plan?.procurementMethod) ?? str(contracts[0]?.procurementMethod);
  const lot = tender?.detail.lot as Record<string, unknown> | undefined;
  const plannedOnly = !tender && contracts.length === 0;
  const tenderDocs = [
    ...tenders.map((t) => documentOf(t, 'tenderNotice', 'Tender notice on e-GP')),
    // an award published elsewhere about this e-GP process: one more document, its source named
    ...(egpOnly.length > 0 ? outside.map((r) => documentOf(r, 'awardNotice', AWARD_SOURCE[r.kind] ?? 'Contract award')) : []),
  ].filter((d): d is OcdsDocument => d !== null);
  const tenderOut: OcdsTender = {
    id: egpTenderId ?? plan?.recordId ?? contracts[0].recordId,
    title: title ?? undefined,
    description: str(tender?.description) ?? str(plan?.description) ?? undefined,
    status: tenderStatus(work.stage, contracts.length > 0),
    // OCDS has no status for a plan nobody followed up: "planned" stays, and says so (review rounds 1-2)
    ...(work.planStale && work.stage === 'planned' && contracts.length === 0 ? { statusDetails: STALE_PLAN_DETAILS } : {}),
    procuringEntity: buyer,
    items,
    value: money(work.estimateTaka) ?? undefined,
    procurementMethod: procurementMethod(methodText) ?? undefined,
    procurementMethodDetails: methodText ?? undefined,
    mainProcurementCategory: procurementCategory(tender?.procurementNature ?? plan?.procurementNature ?? contracts[0]?.procurementNature) ?? undefined,
    tenderPeriod: tender
      ? { startDate: ocdsDateTime(tender.publishedAt) ?? undefined, endDate: ocdsDateTime(tender.closesAt) ?? undefined }
      : plannedOnly && plan
        ? { startDate: ocdsDateTime(plan.detail.planned_advertisement) ?? undefined, endDate: ocdsDateTime(plan.detail.planned_submission) ?? undefined }
        : undefined,
    contractPeriod:
      contracts.length === 0
        ? {
            startDate: ocdsDateTime(lot?.tentative_start) ?? ocdsDateTime(plan?.detail.planned_signing) ?? undefined,
            endDate: ocdsDateTime(lot?.tentative_completion) ?? ocdsDateTime(plan?.plannedCompletion) ?? undefined,
          }
        : undefined,
    eligibilityCriteria: str(tender?.detail.eligibility) ?? undefined,
    numberOfTenderers: contracts.length === 1 && contracts[0].nBids !== null && contracts[0].nBids >= 0 ? contracts[0].nBids : undefined,
    documents: tenderDocs,
  };

  /* planning: the annual procurement plan entry */
  const planDoc = plan ? documentOf(plan, 'procurementPlan', 'Annual procurement plan entry on e-GP') : null;
  const planning = plan
    ? {
        budget: {
          description: [str(plan.detail.budget_type), str(plan.fundingSource)].filter(Boolean).join(', ') || undefined,
          project: str(plan.projectName) ?? undefined,
          projectID: str(plan.projectCode) ?? undefined,
        },
        documents: planDoc ? [planDoc] : undefined,
      }
    : undefined;

  const tag = [
    plan ? 'planning' : null,
    tender ? 'tender' : null,
    tenderOut.status === 'cancelled' ? 'tenderCancellation' : null,
    contracts.length ? 'award' : null,
    contracts.length ? 'contract' : null,
    implementation ? 'implementation' : null,
    terminatedEarly ? 'contractTermination' : null,
  ].filter((t): t is string => t !== null);

  // The release is dated by the latest event in it; a plan alone has none, so it takes the day
  // the plan page was read.
  const date =
    latestDate([
      tenderOut.tenderPeriod && tender ? tenderOut.tenderPeriod.startDate : null,
      ...awards.map((a) => a.date),
      ...contractsOut.map((c) => c.dateSigned),
      ...contractsOut.flatMap((c) => (c.milestones ?? []).map((m) => m.dateMet)),
    ]) ??
    latestDate(egp.map((r) => ocdsDateTime(r.syncedAt))) ??
    ctx.fallbackDate;

  const body = compact({
    ocid,
    date,
    tag,
    initiationType: 'tender' as const,
    language: 'en',
    parties: [...parties.values()],
    buyer,
    planning,
    tender: tenderOut,
    awards,
    contracts: contractsOut,
  });
  // The id first after the ocid, as OCDS examples print them; its hash covers everything else.
  const { ocid: _ocid, ...rest } = body;
  void _ocid;
  return { ocid, id: releaseId(root, body), ...rest } as OcdsRelease;
}

export interface PackageMeta {
  /** The site's origin, "https://…": the package's address and its publisher. */
  origin: string;
  /** This package's own URI. */
  uri: string;
  /** When the data was built (`pub.build_info.built_at`), ISO. */
  publishedDate: string;
}

/** The licence of DeshMap's data (provisional until the owner confirms; said on /data). */
export const DATA_LICENSE = 'https://creativecommons.org/licenses/by/4.0/';

/** The package fields around some releases (docs: OCDS 1.1 release package). */
export function packageHeader(meta: PackageMeta): Omit<OcdsReleasePackage, 'releases' | 'links'> {
  return {
    uri: meta.uri,
    version: '1.1',
    extensions: [LOCATION_EXTENSION_URL],
    publishedDate: ocdsDateTime(meta.publishedDate) ?? meta.publishedDate,
    publisher: { name: 'DeshMap', uri: meta.origin },
    license: DATA_LICENSE,
    publicationPolicy: `${meta.origin}/data#ocds`,
  };
}

export function buildPackage(releases: OcdsRelease[], meta: PackageMeta, next?: string | null): OcdsReleasePackage {
  return { ...packageHeader(meta), releases, ...(next !== undefined ? { links: { next } } : {}) };
}
