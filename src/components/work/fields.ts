// Everything published about a work, grouped the way a person asks about it (docs/SPEC.md §3
// "Everything published"): who is buying, the money, the tender's terms, the firm, the place as
// written. Pure and isomorphic: values are typed facts; the page turns them into words.
//
// A work has several records (plan, tender, contract …) that repeat many fields, sometimes in
// different spellings ("Open Tendering Method" / "OTM"). Each field is read from the record that
// knows it best (the order in PREFER) and shown once, with that record as its source.

import type { WorkFull, WorkRecord } from '@/lib/data/works';
import { toNumber } from '@/lib/indicators';

/* ───────────── procurement methods, in plain words (labels in the work namespace) ───────────── */

export const METHODS = ['otm', 'ltm', 'rfq', 'rfqu', 'rfql', 'ostetm', 'tstm', 'dpm', 'ic', 'qcbs', 'sss', 'sfb', 'lcs', 'sbcq', 'cso', 'dc'] as const;
export type MethodKey = (typeof METHODS)[number];

const METHOD_PATTERNS: [MethodKey, RegExp][] = [
  ['ostetm', /one\s*stage\s*two\s*envelope|\bostetm\b/i],
  ['tstm', /two\s*stage\s*tender|\btstm\b/i],
  ['otm', /open\s*tender|\botm\b/i],
  ['ltm', /limited\s*tender|\bltm\b/i],
  ['rfqu', /quotation\s*unit\s*rate|\brfqu\b/i],
  ['rfql', /quotation\s*lump\s*sum|\brfql\b/i],
  ['rfq', /request\s*for\s*quotation|\brfq\b/i],
  ['dpm', /direct\s*procurement|\bdpm\b/i],
  ['ic', /individual\s*consultant|\bic\b/i],
  ['qcbs', /quality\s*(and\s*)?cost\s*based|\bqcbs\b/i],
  ['sss', /single\s*source|\bsss\b/i],
  ['sfb', /fixed\s*budget|\bsfb\b/i],
  ['lcs', /least\s*cost|\blcs\b/i],
  ['sbcq', /consultants?\W*qualification|\bsbcq\b|\bcqs\b/i],
  ['cso', /community\s*service|\bcso\b/i],
  ['dc', /design\s*contest/i],
];

/** "Open Tendering Method (OTM)", "OTM", "Open Tendering Method" → 'otm'. Null when unknown. */
export function methodKey(raw: string | null | undefined): MethodKey | null {
  if (!raw) return null;
  for (const [key, re] of METHOD_PATTERNS) if (re.test(raw)) return key;
  return null;
}

/* ───────────── where the money comes from ───────────── */

export type BudgetKind = 'revenue' | 'development' | 'own_fund';
export type FundingSource = 'government' | 'aid' | 'own_fund';

/**
 * e-GP writes the budget and the source together and sometimes twice: "Development Government, Aid
 * or Grant", "Revenue Government", "Own Fund Own Fund". Null when the text has a word we do not
 * know, so it is shown as published rather than half-translated.
 */
export function parseFunding(raw: string | null | undefined): { budget: BudgetKind | null; sources: FundingSource[] } | null {
  if (!raw) return null;
  let rest = ` ${raw.toLowerCase().replace(/[.;]/g, ' ')} `;
  let budget: BudgetKind | null = null;
  const take = (re: RegExp) => {
    const hit = re.test(rest);
    rest = rest.replace(re, ' ');
    return hit;
  };
  if (take(/\brevenue\b/g)) budget = 'revenue';
  if (take(/\bdevelopment\b/g)) budget = budget ?? 'development';
  const sources: FundingSource[] = [];
  if (take(/\baid\s+or\s+grant\b/g)) sources.push('aid');
  if (take(/\bown\s+funds?\b/g)) sources.push('own_fund');
  if (take(/\bgovernment\b|\bgob\b/g)) sources.unshift('government');
  if (rest.replace(/[\s,&/]|and/g, '') !== '') return null;
  if (!budget && sources.length === 0) return null;
  return { budget, sources: [...new Set(sources)] };
}

export function budgetKind(raw: string | null | undefined): BudgetKind | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (s === 'revenue') return 'revenue';
  if (s === 'development') return 'development';
  if (/^own\s*funds?$/.test(s)) return 'own_fund';
  return null;
}

/* ───────────── the fields ───────────── */

export interface Lot {
  no: string | null;
  description: string | null;
  quantity: number | null;
  unit: string | null;
  estimateTaka: number | null;
  securityTaka: number | null;
  location: string | null;
  start: string | null;
  completion: string | null;
}

export type FieldValue =
  | { type: 'text'; text: string }
  | { type: 'taka'; taka: number }
  /** An amount printed in US dollars or another currency (round 2, R1); never converted. `currency` absent: US$. */
  | { type: 'usd'; usd: number; currency?: string }
  | { type: 'date'; date: string }
  | { type: 'datetime'; date: string }
  | { type: 'phone'; text: string }
  | { type: 'email'; text: string }
  | { type: 'office'; officeId: string; name: string }
  | { type: 'firm'; firmId: string; name: string }
  | { type: 'method'; method: MethodKey | null; raw: string }
  | { type: 'funding'; budget: BudgetKind | null; sources: FundingSource[]; raw: string }
  | { type: 'budget'; budget: BudgetKind; raw: string }
  | { type: 'reach'; reach: 'national' | 'international'; raw: string }
  | { type: 'lots'; lots: Lot[] }
  | { type: 'project'; name: string | null; code: string | null };

export const GROUPS = ['buyer', 'money', 'tender', 'firm', 'place'] as const;
export type GroupKey = (typeof GROUPS)[number];

export const FIELD_KEYS = [
  // buyer
  'ministry',
  'organization',
  'office',
  'officeAddress',
  'official',
  'officialPhone',
  'officialEmail',
  'officialFax',
  'planApprovedBy',
  // money
  'estimate',
  'contractValue',
  'contractTotal',
  'allocation',
  'totalCost',
  'contractValueUsd',
  'approvedCost',
  'funding',
  'budget',
  'developmentPartner',
  'project',
  'fiscalYear',
  // tender
  'method',
  'reach',
  'packageNo',
  'tenderId',
  'lots',
  'security',
  'documentFee',
  'eligibility',
  'tenderValidUntil',
  'preTenderMeeting',
  // firm
  'firm',
  'firmAddress',
  'partners',
  'contractNo',
  // place
  'workLocation',
  'lotLocation',
  'officeDistrict',
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export interface Field {
  key: FieldKey;
  value: FieldValue;
  /** The record this value was read from (its official page is the source). */
  recordId: string | null;
}

export interface FieldGroup {
  key: GroupKey;
  fields: Field[];
}

export type FieldsInput = Pick<WorkFull, 'records' | 'office' | 'firm' | 'estimateTaka' | 'contractTaka' | 'fiscalYear'>;

const KIND_RANK: Record<WorkRecord['kind'], number> = {
  tender: 0,
  contract: 1,
  plan: 2,
  local_work: 3,
  project: 4,
  // round 2, R1: e-GP's and the older lists' fields first; an award published elsewhere next
  wb_award: 5,
  bppa_award: 6,
  bppa_noa: 7,
  wb_contract: 8,
  aiib_contract: 9,
  mdb_award: 10,
  adp_project: 11,
  ecnec_approval: 12,
  aid_project: 13,
  agency_project: 14,
  relief_order: 15,
  relief_local: 16,
};

/** The round-2 kinds that publish an award outside e-GP (etl.kind_family 'award'). */
const AWARD_KINDS = new Set<WorkRecord['kind']>(['wb_award', 'wb_contract', 'bppa_award', 'bppa_noa', 'aiib_contract', 'mdb_award']);

/** The winning firm an award published outside e-GP names (only names that read as a firm are kept: 12_sources.sql). */
export function awardFirm(r: Pick<WorkRecord, 'detail'>): string | null {
  const winners = Array.isArray(r.detail.winners) ? (r.detail.winners as unknown[]).map(obj) : [];
  return s(r.detail.supplier) ?? s(r.detail.contractor) ?? s(r.detail.winner) ?? s(winners[0]?.name);
}

/**
 * The amount an award prints in a currency other than taka, as printed (12_sources.sql:
 * `amount_usd`, or `amount_foreign` with `amount_currency`); never converted. Null for none.
 * Independent check of R1: BPPA reports in US dollars or euros, AIIB / IsDB notices and World Bank
 * notices in other currencies carried their amount nowhere, and the page said "Amount not published".
 */
export function printedAmount(r: Pick<WorkRecord, 'detail'>): { amount: number; currency: string } | null {
  const usd = toNumber(r.detail.amount_usd);
  if (usd !== null && usd > 0) return { amount: usd, currency: 'USD' };
  const other = toNumber(r.detail.amount_foreign);
  const currency = typeof r.detail.amount_currency === 'string' ? r.detail.amount_currency.trim().toUpperCase() : '';
  if (other !== null && other > 0 && /^[A-Z]{3}$/.test(currency)) return { amount: other, currency };
  return null;
}

const s = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  // e-GP prints "Not applicable", "N/A" or a dash for an empty field.
  return t === '' || /^(n\/?a|not applicable|-+|none|null)$/i.test(t) ? null : t;
};
/** A published text, or null for an empty field and e-GP's "N/A", "Not applicable", "-". */
export const publishedText = s;
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** The records in the order a field is looked for: the tender's notice says most, then the contract, the plan. */
function ordered(records: WorkRecord[]): WorkRecord[] {
  return [...records].sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind]);
}

/** The first record (in `order`) for which `read` gives a value. */
function first<T>(order: WorkRecord[], read: (r: WorkRecord) => T | null | undefined): { value: T; recordId: string } | null {
  for (const r of order) {
    const v = read(r);
    if (v !== null && v !== undefined) return { value: v, recordId: r.recordId };
  }
  return null;
}

function lotsOf(order: WorkRecord[]): { lots: Lot[]; recordId: string } | null {
  const planLots = order.flatMap((r) => (r.kind === 'plan' && Array.isArray(r.detail.lots) ? (r.detail.lots as unknown[]).map(obj).filter((l): l is Record<string, unknown> => !!l) : []));
  const tenderRecord = order.find((r) => r.kind === 'tender' && obj(r.detail.lot));
  const tenderLot = tenderRecord ? obj(tenderRecord.detail.lot) : null;
  if (planLots.length === 0 && !tenderLot) return null;
  const fromPlan = (l: Record<string, unknown>): Lot => ({
    no: s(l.lot_no),
    description: s(l.description),
    quantity: toNumber(l.quantity),
    unit: s(l.unit),
    estimateTaka: toNumber(l.estimate_taka),
    securityTaka: null,
    location: null,
    start: null,
    completion: null,
  });
  const lots = planLots.map(fromPlan);
  if (tenderLot) {
    // The tender notice carries lot 1 only (docs/DATA.md "Source copy as built"); it adds the security and the site.
    const no = s(tenderLot.lot_no) ?? '1';
    const match = lots.find((l) => (l.no ?? '1') === no) ?? (lots.length === 1 ? lots[0] : null);
    const extra = {
      securityTaka: toNumber(tenderLot.security_taka),
      location: s(tenderLot.location),
      start: s(tenderLot.tentative_start),
      completion: s(tenderLot.tentative_completion),
    };
    if (match) Object.assign(match, extra, { description: match.description ?? s(tenderLot.identification) });
    else lots.unshift({ no, description: s(tenderLot.identification), quantity: null, unit: null, estimateTaka: null, ...extra });
  }
  const source = planLots.length ? order.find((r) => r.kind === 'plan')! : tenderRecord!;
  return { lots, recordId: source.recordId };
}

const JV = /\bJVCA\b|joint\s*venture|\bJV\b/i;

/**
 * The published fields of a work, grouped; empty groups and empty fields are left out. Nothing is
 * inferred: a field is here only when a record printed it.
 */
export function publishedFields(work: FieldsInput): FieldGroup[] {
  const order = ordered(work.records);
  const plan = order.find((r) => r.kind === 'plan');
  const contract = [...order].reverse().find((r) => r.kind === 'contract');
  const groups: Record<GroupKey, Field[]> = { buyer: [], money: [], tender: [], firm: [], place: [] };
  const add = (group: GroupKey, key: FieldKey, found: { value: FieldValue; recordId: string | null } | null) => {
    if (found) groups[group].push({ key, value: found.value, recordId: found.recordId });
  };
  const text = (read: (r: WorkRecord) => unknown, records = order) => {
    const hit = first(records, (r) => s(read(r)));
    return hit ? { value: { type: 'text', text: hit.value } as FieldValue, recordId: hit.recordId } : null;
  };
  const taka = (read: (r: WorkRecord) => unknown, records = order) => {
    const hit = first(records, (r) => {
      const n = toNumber(read(r));
      return n !== null && n > 0 ? n : null;
    });
    return hit ? { value: { type: 'taka', taka: hit.value } as FieldValue, recordId: hit.recordId } : null;
  };
  const date = (read: (r: WorkRecord) => unknown, type: 'date' | 'datetime' = 'date') => {
    const hit = first(order, (r) => s(read(r)));
    return hit ? { value: { type, date: hit.value } as FieldValue, recordId: hit.recordId } : null;
  };

  /* who is buying */
  add('buyer', 'ministry', text((r) => r.ministry));
  add('buyer', 'organization', text((r) => r.organization));
  if (work.office) {
    const from = first(order, (r) => (r.officeId === work.office!.officeId ? r.recordId : null));
    add('buyer', 'office', { value: { type: 'office', officeId: work.office.officeId, name: work.office.name }, recordId: from?.value ?? null });
  } else {
    add('buyer', 'office', text((r) => r.officeName));
  }
  add('buyer', 'officeAddress', text((r) => r.officeAddress ?? (work.office?.address || null)));
  const official = first(order, (r) => {
    const name = s(r.officialName);
    const role = s(r.officialDesignation);
    return name && role ? `${name}, ${role}` : (name ?? role);
  });
  if (official) add('buyer', 'official', { value: { type: 'text', text: official.value }, recordId: official.recordId });
  const phone = first(order, (r) => s(r.officialPhone));
  if (phone) add('buyer', 'officialPhone', { value: { type: 'phone', text: phone.value }, recordId: phone.recordId });
  const email = first(order, (r) => s(r.officialEmail));
  if (email) add('buyer', 'officialEmail', { value: { type: 'email', text: email.value }, recordId: email.recordId });
  add('buyer', 'officialFax', text((r) => r.detail.official_fax));
  if (plan) add('buyer', 'planApprovedBy', text((r) => r.detail.signed_by, [plan]));

  /* money */
  if (plan || toNumber(work.estimateTaka)) {
    add('money', 'estimate', plan ? taka((r) => r.valueTaka, [plan]) : null);
    if (!plan) {
      const n = toNumber(work.estimateTaka);
      if (n) add('money', 'estimate', { value: { type: 'taka', taka: n }, recordId: null });
    }
  }
  const contracts = order.filter((r) => r.kind === 'contract');
  if (contracts.length === 1) {
    const sum = toNumber(work.contractTaka) ?? toNumber(contracts[0].valueTaka) ?? 0;
    if (sum > 0) add('money', 'contractValue', { value: { type: 'taka', taka: sum }, recordId: contract?.recordId ?? null });
  } else if (contracts.length > 1) {
    // Each contract with its own value and record; the sum on a line of its own, from no one record
    // (review round 4: the sum was shown as C-573420's "Contract value", twice its own).
    for (const c of contracts) add('money', 'contractValue', taka((r) => r.valueTaka, [c]));
    const sum = toNumber(work.contractTaka) ?? contracts.reduce((acc, r) => acc + (toNumber(r.valueTaka) ?? 0), 0);
    if (sum > 0) add('money', 'contractTotal', { value: { type: 'taka', taka: sum }, recordId: null });
  }
  // Awards published outside e-GP (round 2, R1): their value when e-GP has no contract for the work;
  // a development bank's US dollars as printed, never converted
  if (contracts.length === 0) {
    const awards = order.filter((r) => AWARD_KINDS.has(r.kind));
    const inTaka = taka((r) => r.valueTaka, awards);
    if (inTaka) add('money', 'contractValue', inTaka);
    else {
      const printed = first(awards, (r) => printedAmount(r));
      if (printed)
        add('money', 'contractValueUsd', {
          value: { type: 'usd', usd: printed.value.amount, ...(printed.value.currency === 'USD' ? {} : { currency: printed.value.currency }) },
          recordId: printed.recordId,
        });
    }
  }
  const own = order.find((r) => r.kind === 'local_work' || r.kind === 'project') ?? order.find((r) => r.kind === 'adp_project');
  if (own) {
    // (an ADP book's current allocation before the older list's: KIND_RANK puts 'project' first)
    const adp = order.find((r) => r.kind === 'adp_project');
    add('money', 'allocation', taka((r) => r.valueTaka, adp ? [adp] : [own]));
    add('money', 'totalCost', taka((r) => r.detail.total_project_cost_taka ?? r.detail.project_cost_taka, adp ? [own, adp] : [own]));
  }
  const approval = order.find((r) => r.kind === 'ecnec_approval');
  if (approval) add('money', 'approvedCost', taka((r) => r.valueTaka, [approval]));
  if (!own) {
    const aid = first(order, (r) => (r.kind === 'aid_project' ? toNumber(r.detail.project_cost_usd) ?? toNumber(r.detail.commitment_usd) : null));
    if (aid && aid.value > 0) add('money', 'totalCost', { value: { type: 'usd', usd: aid.value }, recordId: aid.recordId });
  }
  const fundingRaw = first(order, (r) => s(r.fundingSource) ?? s(r.detail.budget_source));
  if (fundingRaw) {
    const parsed = parseFunding(fundingRaw.value);
    add('money', 'funding', {
      value: parsed ? { type: 'funding', budget: parsed.budget, sources: parsed.sources, raw: fundingRaw.value } : { type: 'text', text: fundingRaw.value },
      recordId: fundingRaw.recordId,
    });
    if (!parsed?.budget) {
      const budget = first(order, (r) => {
        const raw = s(r.detail.budget_type);
        const kind = budgetKind(raw);
        return kind && raw ? { kind, raw } : null;
      });
      if (budget) add('money', 'budget', { value: { type: 'budget', budget: budget.value.kind, raw: budget.value.raw }, recordId: budget.recordId });
    }
  }
  add('money', 'developmentPartner', text((r) => r.developmentPartner));
  const project = first(order, (r) => {
    const name = s(r.projectName);
    const code = s(r.projectCode);
    return name || code ? { name, code } : null;
  });
  if (project) add('money', 'project', { value: { type: 'project', ...project.value }, recordId: project.recordId });
  const fy = first([...(plan ? [plan] : []), ...order], (r) => (/^\d{4}-\d{2}$/.test(r.fiscalYear ?? '') ? r.fiscalYear : null));
  if (fy) add('money', 'fiscalYear', { value: { type: 'text', text: fy.value }, recordId: fy.recordId });

  /* the tender's terms */
  const method = first(order, (r) => s(r.procurementMethod));
  if (method) add('tender', 'method', { value: { type: 'method', method: methodKey(method.value), raw: method.value }, recordId: method.recordId });
  const reach = first(order, (r) => {
    const raw = s(r.detail.procurement_type);
    return raw === 'NCT' || raw === 'ICT' ? raw : null;
  });
  if (reach) add('tender', 'reach', { value: { type: 'reach', reach: reach.value === 'ICT' ? 'international' : 'national', raw: reach.value }, recordId: reach.recordId });
  add('tender', 'packageNo', text((r) => r.packageNo));
  add('tender', 'tenderId', text((r) => (r.tenderId ? String(r.tenderId) : null)));
  const lots = lotsOf(order);
  // One lot that only repeats the title says nothing new; its security and site are fields of their own.
  if (lots && (lots.lots.length > 1 || lots.lots.some((l) => l.quantity !== null && l.quantity !== 1))) {
    add('tender', 'lots', { value: { type: 'lots', lots: lots.lots }, recordId: lots.recordId });
  }
  const security = lots ? lots.lots.reduce((acc, l) => acc + (l.securityTaka ?? 0), 0) : 0;
  if (security > 0) add('tender', 'security', { value: { type: 'taka', taka: security }, recordId: order.find((r) => r.kind === 'tender')?.recordId ?? null });
  add('tender', 'documentFee', taka((r) => r.detail.document_price_taka));
  add('tender', 'eligibility', text((r) => r.detail.eligibility));
  add('tender', 'tenderValidUntil', date((r) => r.detail.tender_valid_until));
  add('tender', 'preTenderMeeting', date((r) => r.detail.pre_tender_meeting_start_at, 'datetime'));
  // `category` (a long list of procurement categories) stays in the records' full view.

  /* the firm */
  if (work.firm) {
    add('firm', 'firm', { value: { type: 'firm', firmId: work.firm.firmId, name: work.firm.name }, recordId: contract?.recordId ?? null });
  } else if (contract) {
    add('firm', 'firm', text((r) => r.detail.contractor ?? r.detail.supplier, [contract]));
  } else {
    const award = first(order, (r) => (AWARD_KINDS.has(r.kind) ? awardFirm(r) : null));
    if (award) add('firm', 'firm', { value: { type: 'text', text: award.value }, recordId: award.recordId });
  }
  add('firm', 'firmAddress', contract ? text((r) => r.detail.contractor_address, [contract]) : null);
  if (!groups.firm.some((f) => f.key === 'firmAddress') && work.firm?.address) {
    add('firm', 'firmAddress', { value: { type: 'text', text: work.firm.address }, recordId: null });
  }
  if (contract) {
    const supplier = s(contract.detail.supplier);
    if (supplier && JV.test(supplier)) add('firm', 'partners', { value: { type: 'text', text: supplier }, recordId: contract.recordId });
    add('firm', 'contractNo', text((r) => r.detail.contract_no, [contract]));
  }

  /* the place, as the records write it */
  add('place', 'workLocation', text((r) => r.detail.work_location ?? r.detail.delivery_location ?? r.detail.location_as_printed));
  const lotLocation = lots?.lots.find((l) => l.location)?.location;
  if (lotLocation) add('place', 'lotLocation', { value: { type: 'text', text: lotLocation }, recordId: order.find((r) => r.kind === 'tender')?.recordId ?? null });
  add('place', 'officeDistrict', text((r) => r.detail.office_district));

  return GROUPS.map((key) => ({ key, fields: groups[key] })).filter((g) => g.fields.length > 0);
}

/** "planned_notification_of_award" → "Planned notification of award": raw field names, for the "as published" view. */
export function humanizeKey(key: string): string {
  const words = key.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

/** The record most of a group's facts come from (the first such, on a tie); null when none names one. */
export function groupSource(fields: readonly Pick<Field, 'recordId'>[]): string | null {
  const counts = new Map<string, number>();
  for (const f of fields) if (f.recordId) counts.set(f.recordId, (counts.get(f.recordId) ?? 0) + 1);
  let best: string | null = null;
  for (const [id, n] of counts) if (best === null || n > (counts.get(best) ?? 0)) best = id;
  return best;
}
