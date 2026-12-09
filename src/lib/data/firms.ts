// Firms (docs/SPEC.md §5): who they are, how much they hold, where and for whom they work.
// A firm's works are those where it holds the contract (the largest one, for a work with several):
// `work.firm_id`. Debarment is a name match against the e-GP register, so it is said as "a firm of
// this name is on the debarment list", with the source (docs/DATA.md "firm").

import 'server-only';
import { sql } from '../db';
import { parseNumericId } from '../ids';
import { memo } from './memo';
import type { TopParty } from './places';

export interface Debarment {
  from: string | null;
  to: string | null;
  inForce: boolean;
  /** "name_and_district" or "name_only". */
  match: string | null;
  reason: string | null;
  debarredBy: string | null;
  firmAsListed: string | null;
  addressAsListed: string | null;
  firmsWithThisName: number | null;
  sourceUrl: string | null;
}

export interface FirmDetail {
  firmId: string;
  /** The e-GP account, where the warehouse linked one. */
  tendererId: string | null;
  name: string;
  address: string | null;
  nContracts: number;
  totalTaka: string | null;
  firstSigned: string | null;
  lastSigned: string | null;
  nCompleted: number;
  nOngoing: number;
  nOverdue: number;
  /** Where eCMS gives both an end and a planned completion. */
  nOnTime: number;
  nLate: number;
  nOffices: number;
  /** True only for a debarment in force today matched by name and district, or by a name no other firm has. */
  debarred: boolean;
  debarments: Debarment[];
}

export async function getFirm(firmId: string): Promise<FirmDetail | null> {
  const id = parseNumericId(firmId);
  if (!id) return null;
  const [r] = await sql<
    {
      firm_id: string;
      tenderer_id: string | null;
      name: string;
      address: string | null;
      n_contracts: number | null;
      total_taka: string | null;
      first_signed: string | null;
      last_signed: string | null;
      n_completed: number | null;
      n_ongoing: number | null;
      n_overdue: number | null;
      n_on_time: number | null;
      n_late: number | null;
      n_offices: number | null;
      debarred: boolean | null;
      debarment: Record<string, unknown>[] | null;
    }[]
  >`
    select firm_id::text as firm_id, tenderer_id::text as tenderer_id, name, address, n_contracts, total_taka::text as total_taka,
           first_signed::text as first_signed, last_signed::text as last_signed, n_completed, n_ongoing, n_overdue,
           n_on_time, n_late, n_offices, debarred, debarment
      from pub.firm where firm_id = ${id}`;
  if (!r) return null;
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    firmId: r.firm_id,
    tendererId: r.tenderer_id,
    name: r.name,
    address: r.address,
    nContracts: r.n_contracts ?? 0,
    totalTaka: r.total_taka,
    firstSigned: r.first_signed,
    lastSigned: r.last_signed,
    nCompleted: r.n_completed ?? 0,
    nOngoing: r.n_ongoing ?? 0,
    nOverdue: r.n_overdue ?? 0,
    nOnTime: r.n_on_time ?? 0,
    nLate: r.n_late ?? 0,
    nOffices: r.n_offices ?? 0,
    debarred: Boolean(r.debarred),
    debarments: (r.debarment ?? []).map((d) => ({
      from: str(d.from),
      to: str(d.to),
      inForce: d.in_force === true,
      match: str(d.match),
      reason: str(d.reason),
      debarredBy: str(d.debarred_by),
      firmAsListed: str(d.firm_as_listed),
      addressAsListed: str(d.address_as_listed),
      firmsWithThisName: typeof d.firms_with_this_name === 'number' ? d.firms_with_this_name : null,
      sourceUrl: str(d.source_url),
    })),
  };
}

export interface FirmYear {
  fiscalYear: string;
  nWorks: number;
  taka: string | null;
}

export interface FirmStats {
  byYear: FirmYear[];
  /** The offices it works for most, by contract value. */
  offices: TopParty[];
  /** The districts its works are in (most precise place's district), by number of works. */
  districts: (TopParty & { nameBn: string; nameEn: string })[];
}

/** A firm's works added up by fiscal year, office and district. Kept until the next rebuild. */
export async function getFirmStats(firmId: string): Promise<FirmStats | null> {
  const id = parseNumericId(firmId);
  if (!id) return null;
  return memo(`firm-stats:${id}`, async () => {
    const [byYear, offices, districts] = await Promise.all([
      sql<{ fy: string; n: number; taka: string | null }[]>`
        select coalesce(fiscal_year, 'unknown') as fy, count(*)::int as n, sum(contract_taka)::text as taka
          from pub.work where firm_id = ${id} group by 1 order by 1`,
      sql<{ id: string; name: string; n: number; taka: string | null }[]>`
        select o.office_id::text as id, o.name, t.n, t.taka::text as taka
          from (select office_id, count(*)::int as n, sum(contract_taka) as taka from pub.work
                 where firm_id = ${id} and office_id is not null group by 1 order by 3 desc nulls last limit 10) t
          join pub.office o using (office_id) order by t.taka desc nulls last`,
      sql<{ id: string; name_bn: string; name_en: string; n: number; taka: string | null }[]>`
        select p.place_id as id, p.name_bn, p.name_en, t.n, t.taka::text as taka
          from (select district_id, count(*)::int as n, sum(contract_taka) as taka from pub.work
                 where firm_id = ${id} and district_id is not null group by 1 order by 2 desc limit 20) t
          join pub.place p on p.place_id = t.district_id order by t.n desc`,
    ]);
    return {
      byYear: byYear.map((r) => ({ fiscalYear: r.fy, nWorks: r.n, taka: r.taka })),
      offices: offices.map((r) => ({ id: r.id, name: r.name, nWorks: r.n, taka: r.taka })),
      districts: districts.map((r) => ({ id: r.id, name: r.name_en, nameBn: r.name_bn, nameEn: r.name_en, nWorks: r.n, taka: r.taka })),
    };
  });
}
