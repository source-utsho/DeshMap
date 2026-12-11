// Citizen confirmation in the database (docs/LOCATE.md method 8, migration 142): writes go only to
// deshmap_test (src/test/db.ts). The site keys are checked against the live `pub` read-only: the
// build's SQL rule (etl/build/hooks/site_place_key.sql, created as a temporary function in this
// session only) must give the same key as src/lib/contrib/confirm.ts for real pins and lines.

import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { sql as liveSql, type Sql } from '../db';
import { createIdentity } from '../identity';
import { parseStretch } from '../loc/how';
import { placeKey, tallyVotes, type SiteVote } from './confirm';
import { confirmGateOpen, createContribution, moderate, pendingConfirm, siteVotes, sitesInQuestion } from './store';

const db = testSql() as unknown as Sql;
const RECORD = 'T-9000000142';
const OTHER = 'T-9000000143';
const KEY = 'typed:90400000:23800000';
const fakeLocate = async () => ({ unionId: null, upazilaId: null, districtId: null });
const identities: string[] = [];
const accounts: string[] = [];

async function account(): Promise<string> {
  const id = randomBytes(16).toString('base64url').slice(0, 22);
  await db`insert into app.account (account_id, display_name, webauthn_user_id) values (${id}, 'test-confirm', ${randomBytes(16).toString('base64url')})`;
  accounts.push(id);
  return id;
}

async function person(): Promise<string> {
  const id = (await createIdentity(db)).identityId;
  identities.push(id);
  return id;
}

async function answer(identityId: string, value: 'yes' | 'no' | 'not_sure', recordId = RECORD, key = KEY, accountId: string | null = null): Promise<string> {
  const id = await createContribution({ identityId, accountId, recordId, item: { kind: 'confirm', placeKey: key, answer: value } }, db);
  await moderate({ contributionId: id, action: 'approve', reason: null, actor: 'test-confirm' }, fakeLocate, db);
  return id;
}

async function sqlTally(recordIds: string[]) {
  return db<{ place_key: string; n_yes: number; n_no: number; n_not_sure: number; outcome: string }[]>`select * from app.site_tally(${recordIds})`;
}

afterAll(async () => {
  await db`delete from app.contribution where identity_id = any(${identities})`;
  await db`delete from app.media where identity_id = any(${identities})`;
  await db`delete from app.moderation_log where identity_id = any(${identities}) or actor = 'test-confirm'`;
  await db`delete from app.session where account_id = any(${accounts})`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await db`delete from app.account where account_id = any(${accounts})`;
  await db.end({ timeout: 5 });
});

describe('answers to "Is this the site?"', () => {
  it('are stored with only the key and the answer, and count only once approved', async () => {
    const a = await person();
    const id = await createContribution({ identityId: a, accountId: null, recordId: RECORD, item: { kind: 'confirm', placeKey: KEY, answer: 'yes' } }, db);
    const [row] = await db<{ lng: number | null; lat: number | null; place_key: string; answer: string }[]>`
      select lng, lat, place_key, answer from app.contribution where contribution_id = ${id}`;
    expect(row).toEqual({ lng: null, lat: null, place_key: KEY, answer: 'yes' });
    expect(await pendingConfirm({ identityId: a, accountId: null }, [RECORD, OTHER], KEY, db)).toBe(true);
    expect(await siteVotes([RECORD], db)).toEqual([]);
    await moderate({ contributionId: id, action: 'approve', reason: null, actor: 'test-confirm' }, fakeLocate, db);
    expect(await pendingConfirm({ identityId: a, accountId: null }, [RECORD], KEY, db)).toBe(false);
    expect((await siteVotes([RECORD], db)).map((v) => v.answer)).toEqual(['yes']);
  });

  it('the database refuses a confirm without a key or with a position', async () => {
    const a = await person();
    await expect(db`insert into app.contribution (kind, record_id, identity_id, answer) values ('confirm', ${RECORD}, ${a}, 'yes')`).rejects.toThrow();
    await expect(
      db`insert into app.contribution (kind, record_id, identity_id, answer, place_key, lng, lat, zoom) values ('confirm', ${RECORD}, ${a}, 'yes', ${KEY}, 90.4, 23.8, 16)`,
    ).rejects.toThrow();
  });

  it('a second person’s yes confirms; one no puts it to review; a second no hides it — in SQL as in TypeScript', async () => {
    const records = [RECORD];
    // the first person (above) said yes
    await answer(await person(), 'yes');
    let [t] = await sqlTally(records);
    expect(t).toMatchObject({ n_yes: 2, n_no: 0, outcome: 'confirmed' });

    const c = await person();
    await answer(c, 'not_sure');
    [t] = await sqlTally(records);
    expect(t).toMatchObject({ n_yes: 2, n_not_sure: 1, outcome: 'confirmed' });

    await answer(await person(), 'no');
    [t] = await sqlTally(records);
    expect(t.outcome).toBe('review');

    // the not-sure person changes their mind: their latest answer counts, once
    await answer(c, 'no');
    [t] = await sqlTally(records);
    expect(t).toMatchObject({ n_yes: 2, n_no: 2, n_not_sure: 0, outcome: 'disputed' });

    const ts = tallyVotes(await siteVotes(records, db)).get(KEY);
    expect(ts).toMatchObject({ yes: t.n_yes, no: t.n_no, notSure: t.n_not_sure, outcome: t.outcome });

    const listed = (await sitesInQuestion({}, db)).find((s) => s.recordId === RECORD && s.placeKey === KEY);
    expect(listed?.outcome).toBe('disputed');
  });

  it('a taken-down answer stops counting', async () => {
    const key = 'typed:90400001:23800001';
    const a = await answer(await person(), 'yes', OTHER, key);
    await answer(await person(), 'yes', OTHER, key);
    expect((await sqlTally([OTHER])).find((r) => r.place_key === key)?.outcome).toBe('confirmed');
    await moderate({ contributionId: a, action: 'remove', reason: 'spam', actor: 'test-confirm' }, fakeLocate, db);
    expect((await sqlTally([OTHER])).find((r) => r.place_key === key)?.outcome).toBe('open');
  });

  it('an approved photo within 300 m of a pin is a yes for that pin, and keeps only the distance', async () => {
    const key = 'typed:90410000:23810000';
    const a = await person();
    const media = `m${a.slice(0, 21)}`;
    await db`insert into app.media (media_id, identity_id, stored_name, width, height, bytes, thumb_width, thumb_height, thumb_bytes, source_type, source_bytes, gps_lat, gps_lng)
             values (${media}, ${a}, ${`aa/${a.slice(0, 22).padEnd(32, 'x')}`}, 800, 600, 1000, 480, 360, 500, 'image/jpeg', 2000, 23.8115, 90.41)`;
    const id = await createContribution({ identityId: a, accountId: null, recordId: OTHER, item: { kind: 'photos', photos: [{ mediaId: media, tag: 'during' }] } }, db);
    const sitesOf = async () => [
      { placeKey: key, at: [90.41, 23.81] as [number, number] },
      { placeKey: 'typed:90500000:23810000', at: [90.5, 23.81] as [number, number] },
    ];
    await moderate({ contributionId: id, action: 'approve', reason: null, actor: 'test-confirm', sitesOf }, fakeLocate, db);
    const votes = await db<{ place_key: string; distance_m: number }[]>`select place_key, distance_m from app.site_photo_vote where contribution_id = ${id}`;
    expect(votes).toEqual([{ place_key: key, distance_m: 167 }]);
    const [m] = await db<{ gps_lat: number | null }[]>`select gps_lat from app.media where media_id = ${media}`;
    expect(m.gps_lat).toBeNull();
    // the photo's author also says yes explicitly: still one person
    await answer(a, 'yes', OTHER, key);
    const v: SiteVote[] = (await siteVotes([OTHER], db)).filter((x) => x.placeKey === key);
    expect(v.map((x) => x.via).sort()).toEqual(['answer', 'photo']);
    expect((await sqlTally([OTHER])).find((r) => r.place_key === key)).toMatchObject({ n_yes: 1, outcome: 'open' });
    await answer(await person(), 'yes', OTHER, key);
    expect((await sqlTally([OTHER])).find((r) => r.place_key === key)?.outcome).toBe('confirmed');
  });

  it('one device and the accounts signed in on it are one person (answer without signing in, then signed in)', async () => {
    const key = 'typed:90420000:23820000';
    const device = await person();
    const acct = await account();
    await answer(device, 'yes', OTHER, key); // not signed in
    await answer(device, 'yes', OTHER, key, acct); // the same phone, signed in
    let t = (await sqlTally([OTHER])).find((r) => r.place_key === key);
    expect(t).toMatchObject({ n_yes: 1, outcome: 'open' });
    expect(tallyVotes(await siteVotes([OTHER], db)).get(key)).toMatchObject({ yes: 1, outcome: 'open' });
    // two "no" from the same person in the same way cannot hide a pin either
    const key2 = 'typed:90420001:23820001';
    await answer(device, 'no', OTHER, key2);
    await answer(device, 'no', OTHER, key2, acct);
    expect((await sqlTally([OTHER])).find((r) => r.place_key === key2)).toMatchObject({ n_no: 1, outcome: 'review' });

    // the account on a second phone, and that phone used without signing in, linked by a sign-in
    // session only: still the same person, however far the links go
    const phone2 = await person();
    await db`insert into app.session (token_hash, account_id, identity_id, expires_at) values (${randomBytes(32).toString('hex')}, ${acct}, ${phone2}, now() + interval '1 day')`;
    await answer(phone2, 'yes', OTHER, key);
    t = (await sqlTally([OTHER])).find((r) => r.place_key === key);
    expect(t).toMatchObject({ n_yes: 1, outcome: 'open' });
    // a different person makes two
    await answer(await person(), 'yes', OTHER, key);
    expect((await sqlTally([OTHER])).find((r) => r.place_key === key)).toMatchObject({ n_yes: 2, outcome: 'confirmed' });
  });

  it('the author of a citizen pin does not count for that pin', async () => {
    const author = await person();
    const pin = await createContribution({ identityId: author, accountId: null, recordId: OTHER, item: { kind: 'pin', lng: 90.43, lat: 23.83, zoom: 17 } }, db);
    await moderate({ contributionId: pin, action: 'approve', reason: null, actor: 'test-confirm' }, fakeLocate, db);
    const key = `citizen:${pin}`;
    await answer(author, 'yes', OTHER, key);
    await answer(await person(), 'yes', OTHER, key);
    expect((await sqlTally([OTHER])).find((r) => r.place_key === key)).toMatchObject({ n_yes: 1, outcome: 'open' });
    await answer(await person(), 'yes', OTHER, key);
    expect((await sqlTally([OTHER])).find((r) => r.place_key === key)).toMatchObject({ n_yes: 2, outcome: 'confirmed' });
  });

  it('the gate is closed until a passing measurement opens it', async () => {
    expect(await confirmGateOpen(db)).toBe(false);
  });
});

describe('site keys: the build’s SQL and the page agree on live pins and lines', () => {
  it('for a sample of pub.work_place rows', async () => {
    const fn = (await readFile(new URL('../../../etl/build/hooks/site_place_key.sql', import.meta.url), 'utf8')).replace('etl.site_place_key', 'pg_temp.site_place_key');
    const rows = await liveSql.begin(async (tx) => {
      await tx.unsafe(fn);
      return tx<{ precision: number; road_code: string | null; feature_id: string | null; stretch_m: string | null; geometry: string | null; sql_key: string | null }[]>`
        select precision, road_code, to_jsonb(wp) ->> 'feature_id' as feature_id, to_jsonb(wp) ->> 'stretch_m' as stretch_m,
               case when precision = 1 then st_asgeojson(geom, 6) end as geometry,
               pg_temp.site_place_key(precision::int, to_jsonb(wp) ->> 'feature_id', road_code, (to_jsonb(wp) ->> 'stretch_m')::int4range, geom) as sql_key
          from pub.work_place wp tablesample system (2) repeatable (142)
         where precision <= 2
         limit 400`;
    });
    expect(rows.length).toBeGreaterThan(50);
    let pins = 0;
    for (const r of rows) {
      const g = r.geometry ? (JSON.parse(r.geometry) as { type: string; coordinates: [number, number] }) : null;
      const key = placeKey({ precision: r.precision, featureId: r.feature_id, roadCode: r.road_code, stretch: parseStretch(r.stretch_m), point: g?.type === 'Point' ? g.coordinates : null });
      expect(key, JSON.stringify(r)).toBe(r.sql_key);
      if (key?.startsWith('typed:')) pins++;
    }
    expect(pins).toBeGreaterThan(5);
  });
});
