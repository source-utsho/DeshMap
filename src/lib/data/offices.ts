// Offices (docs/SPEC.md §5): the buying offices of government work. `office_id` is a stable hash
// of organisation + office name (docs/DATA.md "Ids": the ministry is not in the key).

import 'server-only';
import { sql } from '../db';
import { parseNumericId } from '../ids';
import { memo } from './memo';
import type { FirmYear } from './firms';
import { getPlace, type TopParty } from './places';
import type { PlaceRef } from './types';

export interface OfficeDetail {
  officeId: string;
  name: string;
  ministry: string | null;
  organization: string | null;
  /** The district the office is in (where it buys from, not necessarily where its works are). */
  district: PlaceRef | null;
  address: string | null;
  nWorks: number;
  totalTaka: string | null;
  contractTaka: string | null;
  nContracts: number;
}

export async function getOffice(officeId: string): Promise<OfficeDetail | null> {
  const id = parseNumericId(officeId);
  if (!id) return null;
  const [r] = await sql<
    {
      office_id: string;
      name: string;
      ministry: string | null;
      organization: string | null;
      district_id: string | null;
      address: string | null;
      n_works: number | null;
      total_taka: string | null;
      contract_taka: string | null;
      n_contracts: number | null;
    }[]
  >`
    select office_id::text as office_id, name, ministry, organization, district_id, address, n_works,
           total_taka::text as total_taka, contract_taka::text as contract_taka, n_contracts
      from pub.office where office_id = ${id}`;
  if (!r) return null;
  const d = r.district_id ? await getPlace(r.district_id) : null;
  return {
    officeId: r.office_id,
    name: r.name,
    ministry: r.ministry,
    organization: r.organization,
    district: d ? { placeId: d.placeId, tier: d.tier, nameBn: d.nameBn, nameEn: d.nameEn, slug: d.slug } : null,
    address: r.address,
    nWorks: r.n_works ?? 0,
    totalTaka: r.total_taka,
    contractTaka: r.contract_taka,
    nContracts: r.n_contracts ?? 0,
  };
}

export interface OfficeStats {
  byYear: FirmYear[];
  /** The firms it uses most, by contract value. */
  firms: TopParty[];
  /** The districts its works are in, by number of works. */
  districts: (TopParty & { nameBn: string; nameEn: string })[];
}

/** An office's works added up by fiscal year, firm and district. Kept until the next rebuild. */
export async function getOfficeStats(officeId: string): Promise<OfficeStats | null> {
  const id = parseNumericId(officeId);
  if (!id) return null;
  return memo(`office-stats:${id}`, async () => {
    const [byYear, firms, districts] = await Promise.all([
      sql<{ fy: string; n: number; taka: string | null }[]>`
        select coalesce(fiscal_year, 'unknown') as fy, count(*)::int as n, sum(value_taka)::text as taka
          from pub.work where office_id = ${id} group by 1 order by 1`,
      sql<{ id: string; name: string; n: number; taka: string | null }[]>`
        select f.firm_id::text as id, f.name, t.n, t.taka::text as taka
          from (select firm_id, count(*)::int as n, sum(contract_taka) as taka from pub.work
                 where office_id = ${id} and firm_id is not null group by 1 order by 3 desc nulls last limit 10) t
          join pub.firm f using (firm_id) order by t.taka desc nulls last`,
      sql<{ id: string; name_bn: string; name_en: string; n: number; taka: string | null }[]>`
        select p.place_id as id, p.name_bn, p.name_en, t.n, t.taka::text as taka
          from (select district_id, count(*)::int as n, sum(value_taka) as taka from pub.work
                 where office_id = ${id} and district_id is not null group by 1 order by 2 desc limit 20) t
          join pub.place p on p.place_id = t.district_id order by t.n desc`,
    ]);
    return {
      byYear: byYear.map((r) => ({ fiscalYear: r.fy, nWorks: r.n, taka: r.taka })),
      firms: firms.map((r) => ({ id: r.id, name: r.name, nWorks: r.n, taka: r.taka })),
      districts: districts.map((r) => ({ id: r.id, name: r.name_en, nameBn: r.name_bn, nameEn: r.name_en, nWorks: r.n, taka: r.taka })),
    };
  });
}
