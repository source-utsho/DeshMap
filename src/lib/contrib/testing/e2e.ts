// Helpers for the end-to-end tests of contributions, accounts and moderation (e2e/contrib-*,
// e2e/auth-*, e2e/admin-*). They run against the development server, which writes to the
// development database: every test removes what it created (identities, accounts, contributions,
// photo files, log entries of its own moderator), found by the cookies of its browser context.

import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { APIRequestContext, BrowserContext } from '@playwright/test';
import postgres from 'postgres';

let client: ReturnType<typeof postgres> | null = null;

export function e2eDb() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set: run the end-to-end tests with the settings loaded');
    client = postgres(url, { max: 2, onnotice: () => {} });
  }
  return client;
}

export async function closeE2eDb(): Promise<void> {
  await client?.end({ timeout: 5 });
  client = null;
}

/** A made-up client address per test, so rate limits of one test never meet another's. */
export function testIp(): string {
  const n = () => 1 + Math.floor(Math.random() * 250);
  return `10.${n()}.${n()}.${n()}`;
}

/** Headers a browser would send with a same-origin request from a DeshMap page. */
export function sameOrigin(baseURL: string, ip: string): Record<string, string> {
  return { origin: new URL(baseURL).origin, 'x-real-ip': ip };
}

/** The device identity in a context's cookies (the part before the signature). */
export async function identityOf(context: BrowserContext): Promise<string | null> {
  const cookie = (await context.cookies()).find((c) => c.name === 'dm_id');
  return cookie ? cookie.value.slice(0, cookie.value.lastIndexOf('.')) : null;
}

/** A real work in Kapasia (U-166), placed at upazila level, under way: what most citizens will see. */
export async function sampleWork(offset = 0): Promise<{ recordId: string; headline: string }> {
  const [row] = await e2eDb()<{ anchor_record_id: string; headline_bn: string }[]>`
    select anchor_record_id, headline_bn from pub.work
     where upazila_id = 'U-166' and best_precision = 4 and stage = 'under_way' and anchor_record_id like 'C-%'
     order by work_id offset ${offset} limit 1`;
  return { recordId: row.anchor_record_id, headline: row.headline_bn };
}

/** Signs a request context in to the moderation console as an e2e moderator. */
export async function adminSignIn(request: APIRequestContext, baseURL: string, label = `e2e-mod-${Date.now()}`): Promise<string> {
  const key = process.env.DESHMAP_ADMIN_KEY;
  if (!key) throw new Error('DESHMAP_ADMIN_KEY is not set');
  const response = await request.post('/api/admin/login', { data: { key, label }, headers: sameOrigin(baseURL, testIp()) });
  if (response.status() !== 200) throw new Error(`admin sign-in failed: ${response.status()}`);
  return label;
}

interface Before {
  kind: 'photos' | 'report' | 'open' | 'answer';
  status?: 'pending' | 'approved';
  /** The work it is about; an open report is about none, but a place. */
  recordId?: string;
  placeId?: string;
  openReportId?: string;
  /** The words of a report. */
  text?: string;
  /** A photo with it, as WebP. */
  picture?: Buffer;
}

/**
 * Sent before people's posts were on (docs/specs/network-3-posts, C66): while they are, no address takes any of
 * these. From a device of its own, which goes with cleanUp({ identities: [identityId] }).
 */
export async function seedBefore({ kind, status = 'pending', recordId, placeId, openReportId, text, picture }: Before): Promise<{ id: string; identityId: string }> {
  const db = e2eDb();
  const identityId = randomBytes(16).toString('base64url');
  await db`insert into app.identity (identity_id) values (${identityId})`;
  const done = status === 'pending' ? null : new Date(Date.now() - 86_400_000);
  const [row] = await db<{ id: string }[]>`
    insert into app.contribution (kind, status, identity_id, record_id, place_id, open_report_id, category, body, photo_shows, created_at, moderated_at, moderated_by)
    values (${kind}, ${status}, ${identityId}, ${recordId ?? null}, ${placeId ?? null}, ${openReportId ?? null}, ${kind === 'report' ? 'stopped' : null}, ${text ?? null}, ${kind === 'open' ? 'drain' : null},
            now() - interval '3 days', ${done}, ${done && 'e2e-mod'})
    returning contribution_id::text as id`;
  if (picture) {
    const stored = `${identityId.slice(0, 2)}/${randomBytes(24).toString('base64url')}`;
    const file = join(process.env.DESHMAP_DATA_DIR!, 'uploads', stored);
    await mkdir(dirname(file), { recursive: true });
    for (const suffix of ['.webp', '.t.webp']) await writeFile(`${file}${suffix}`, picture);
    await db`
      insert into app.media (media_id, identity_id, contribution_id, position, tag, stored_name, width, height, bytes, thumb_width, thumb_height, thumb_bytes, source_type, source_bytes)
      values (${randomBytes(16).toString('base64url')}, ${identityId}, ${row!.id}, 1, 'during', ${stored}, 480, 360, ${picture.length}, 480, 360, ${picture.length}, 'image/jpeg', ${picture.length})`;
  }
  return { id: row!.id, identityId };
}

/** Removes everything these identities and accounts created, and the log rows and sessions of these moderators. */
export async function cleanUp({ identities = [], accounts: accountIds = [], moderators = [] }: { identities?: (string | null)[]; accounts?: string[]; moderators?: string[] }): Promise<void> {
  const db = e2eDb();
  const ids = identities.filter((i): i is string => Boolean(i));
  const accounts = [
    ...accountIds,
    ...(ids.length ? (await db<{ account_id: string }[]>`select distinct account_id from app.contribution where identity_id = any(${ids}) and account_id is not null`).map((r) => r.account_id) : []),
  ];
  const media = ids.length ? await db<{ stored_name: string }[]>`select stored_name from app.media where identity_id = any(${ids})` : [];
  const dir = process.env.DESHMAP_DATA_DIR;
  if (dir) for (const m of media) for (const suffix of ['.webp', '.t.webp']) await rm(join(dir, 'uploads', `${m.stored_name}${suffix}`), { force: true });
  if (ids.length || accounts.length) {
    const contributions = (
      await db<{ id: string }[]>`select contribution_id::text as id from app.contribution where identity_id = any(${ids}) or account_id = any(${accounts})`
    ).map((r) => r.id);
    await db`delete from app.moderation_log where identity_id = any(${ids}) or account_id = any(${accounts}) or contribution_id = any(${contributions}::bigint[])`;
    await db`delete from app.contribution where contribution_id = any(${contributions}::bigint[])`;
    await db`delete from app.media where identity_id = any(${ids})`;
    await db`delete from app.account where account_id = any(${accounts})`;
    await db`delete from app.identity where identity_id = any(${ids})`;
  }
  if (moderators.length) {
    await db`delete from app.moderation_log where actor = any(${moderators}) or (action = 'sign_in_failed' and detail ->> 'label' = any(${moderators}))`;
    await db`delete from app.admin_session where label = any(${moderators})`;
  }
}

/** Accounts made by the e2e tests (their display names start with "e2e"). */
export async function e2eAccounts(): Promise<string[]> {
  return (await e2eDb()<{ account_id: string }[]>`select account_id from app.account where display_name like 'e2e%'`).map((r) => r.account_id);
}
