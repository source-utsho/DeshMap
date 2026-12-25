// What a post keeps of its page (docs/specs/network-3-posts, C22, C30), against the live `pub` (read
// only). Samples are picked from the data, so the tests survive a rebuild; each is compared with what
// the page itself reads and puts in its heading.

import { afterAll, describe, expect, it } from 'vitest';
import { workHeadline } from '@/components/work/WorkCard';
import { officeNameFor } from '../ai/organizations';
import { getFirm, getOffice, getPlace, getWork } from '../data';
import { sql } from '../db';
import { LANGS, placeName, type Lang } from '../i18n';
import { resolvePage, type PostPage } from './page';
import { goneRecordId } from './testing';
import type { PageKind } from './types';

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

/** The titles are the headings; the record's own spelling may differ from ours in how য় is stored. */
function expectHeading(page: PostPage | null, heading: (lang: Lang) => string): void {
  for (const lang of LANGS) expect(lang === 'bn' ? page?.titleBn : page?.titleEn, lang).toBe(heading(lang).normalize('NFC'));
}

describe('a work', () => {
  it('is itself, by whichever of its record ids it is asked for, however that is typed', async () => {
    const [{ anchor, member }] = await sql<{ anchor: string; member: string }[]>`
      select w.anchor_record_id as anchor, r.record_id as member from pub.work w join pub.record r on r.work_id = w.work_id
       where w.n_records >= 3 and r.record_id <> w.anchor_record_id and r.kind = 'plan' limit 1`;
    const work = await getWork(anchor);
    const page = await resolvePage({ kind: 'work', id: anchor });
    expect(page).toMatchObject({ kind: 'work', id: anchor });
    expectHeading(page, (lang) => workHeadline(work!.card, lang));
    expect(await resolvePage({ kind: 'work', id: member })).toEqual(page);
    expect(await resolvePage({ kind: 'work', id: ` ${member.toLowerCase()}` })).toEqual(page);
  });

  it('has the stage and the stale plan its page shows today', async () => {
    // By its date as well: past it, with nothing published since, a work is not shown as under way (feedStage).
    const samples = await sql<{ id: string }[]>`
      select min(anchor_record_id) as id from pub.work group by stage, coalesce(overdue, false), coalesce(plan_stale, false), planned_completion < current_date`;
    const seen = new Set<string>();
    for (const { id } of samples) {
      const work = await getWork(id);
      const page = await resolvePage({ kind: 'work', id });
      expect({ stage: page?.stage, planStale: page?.planStale }, id).toEqual({ stage: work!.card.stage, planStale: Boolean(work!.card.planStale) });
      seen.add(`${page!.stage}${page!.planStale ? ', stale' : ''}`);
    }
    for (const stage of ['planned', 'planned, stale', 'under_way', 'overdue', 'completed']) expect([...seen]).toContain(stage);
  });

  it('is named by its headline, not by the long title the record prints', async () => {
    const [{ id }] = await sql<{ id: string }[]>`select anchor_record_id as id from pub.work where char_length(title_en) > 300 and headline_bn is not null limit 1`;
    const work = await getWork(id);
    const page = await resolvePage({ kind: 'work', id });
    expectHeading(page, (lang) => workHeadline(work!.card, lang));
    expect(page!.titleBn.length).toBeLessThan(work!.titleEn!.length);
  });
});

describe('a place, an office and a firm', () => {
  it('a place, up to the whole country', async () => {
    const [{ id: union }] = await sql<{ id: string }[]>`select place_id as id from pub.place where tier = 'union' and status = 'current' limit 1`;
    for (const id of ['BD', 'U-166', union]) {
      const place = await getPlace(id);
      const page = await resolvePage({ kind: 'place', id });
      expect(page, id).toMatchObject({ kind: 'place', id, stage: null, planStale: false });
      expectHeading(page, (lang) => placeName(place!, lang));
    }
  });

  it('a place that was replaced is the one that took over', async () => {
    const [{ id, successor }] = await sql<{ id: string; successor: string }[]>`
      select place_id as id, successor_id as successor from pub.place where status <> 'current' and successor_id is not null limit 1`;
    const page = await resolvePage({ kind: 'place', id });
    expect(page).toEqual(await resolvePage({ kind: 'place', id: successor }));
    expect(page?.id).toBe(successor);
  });

  it('an office, in English where its Bangla name is known in English, and a firm', async () => {
    const inBangla = await sql<{ id: string; name: string }[]>`select office_id::text as id, name from pub.office where name ~ '[ঀ-৿]' order by office_id limit 200`;
    const known = inBangla.find((o) => officeNameFor(o.name, 'en') !== o.name);
    expect(known).toBeDefined();
    const [other] = await sql<{ id: string; name: string }[]>`select office_id::text as id, name from pub.office where name ~ '^[A-Za-z]' limit 1`;
    for (const { id } of [known!, other]) {
      const office = await getOffice(id);
      const page = await resolvePage({ kind: 'office', id });
      expect(page).toMatchObject({ kind: 'office', id, stage: null, planStale: false });
      expectHeading(page, (lang) => officeNameFor(office!.name, lang));
    }
    const [{ id }] = await sql<{ id: string }[]>`select firm_id::text as id from pub.firm limit 1`;
    const firm = await getFirm(id);
    const page = await resolvePage({ kind: 'firm', id });
    expect(page).toMatchObject({ kind: 'firm', id, stage: null, planStale: false });
    expectHeading(page, () => firm!.name);
  });
});

describe('no page', () => {
  it.each<[PageKind, string[]]>([
    ['work', [goneRecordId(), 'T-999999999999999', '', 'U-166', '1048576', 'C-1; drop table app.post', 'C-1\u0000']],
    ['place', ['U-999999', 'gazipur-kapasia', '', 'T-1', '166', 'U-1\u0000']],
    ['office', ['9007199254740991', '0', '-1', 'x', '', 'U-166', '99999999999999999999']],
    ['firm', ['9007199254740991', '0', 'C-1', '1.5', '']],
  ])('a %s that is in no data, and an id that is none', async (kind, ids) => {
    for (const id of ids) expect(await resolvePage({ kind, id }), JSON.stringify(id)).toBeNull();
  });
});
