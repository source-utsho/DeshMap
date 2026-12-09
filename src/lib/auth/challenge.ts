// A WebAuthn ceremony in progress: the challenge the authenticator must sign, kept in
// app.auth_challenge for five minutes and answered at most once. The browser holds only the row's
// id, in a short signed cookie, so one browser cannot answer another's challenge.

import 'server-only';
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { sql as defaultSql, type Sql } from '../db';
import { sessionKey, signedValue, verifySigned } from '../identity/token';
import { secureCookies } from './rp';

export const CHALLENGE_COOKIE = 'dm_webauthn';
const PURPOSE = 'webauthn:v1';
export const CHALLENGE_SECONDS = 300;

export type ChallengePurpose = 'register' | 'login' | 'add_passkey';

export interface PendingCeremony {
  purpose: ChallengePurpose;
  challenge: string;
  accountId: string | null;
  webauthnUserId: string | null;
  displayName: string | null;
}

export async function insertChallenge(c: PendingCeremony, db: Sql = defaultSql): Promise<string> {
  const id = randomBytes(18).toString('base64url');
  await db`insert into app.auth_challenge (challenge_id, purpose, challenge, account_id, webauthn_user_id, display_name, expires_at)
           values (${id}, ${c.purpose}, ${c.challenge}, ${c.accountId}, ${c.webauthnUserId}, ${c.displayName},
                   now() + make_interval(secs => ${CHALLENGE_SECONDS}))`;
  return id;
}

/** Reads and deletes in one statement: a second answer finds nothing. Null when expired or for another purpose. */
export async function consumeChallenge(id: string, purposes: readonly ChallengePurpose[], db: Sql = defaultSql): Promise<PendingCeremony | null> {
  const [row] = await db<{ purpose: ChallengePurpose; challenge: string; account_id: string | null; webauthn_user_id: string | null; display_name: string | null; live: boolean }[]>`
    delete from app.auth_challenge where challenge_id = ${id}
    returning purpose, challenge, account_id, webauthn_user_id, display_name, expires_at > now() as live`;
  if (!row || !row.live || !purposes.includes(row.purpose)) return null;
  return { purpose: row.purpose, challenge: row.challenge, accountId: row.account_id, webauthnUserId: row.webauthn_user_id, displayName: row.display_name };
}

/** Stores the ceremony and gives the browser its id. Route handlers only. */
export async function saveChallenge(c: PendingCeremony, db: Sql = defaultSql): Promise<void> {
  const id = await insertChallenge(c, db);
  (await cookies()).set(CHALLENGE_COOKIE, signedValue(id, sessionKey(), PURPOSE), {
    httpOnly: true,
    sameSite: 'strict',
    secure: secureCookies(),
    path: '/api/auth',
    maxAge: CHALLENGE_SECONDS,
  });
}

/** The ceremony this browser started, used up. Route handlers only. */
export async function takeChallenge(purposes: readonly ChallengePurpose[], db: Sql = defaultSql): Promise<PendingCeremony | null> {
  const jar = await cookies();
  const id = verifySigned(jar.get(CHALLENGE_COOKIE)?.value, sessionKey(), PURPOSE);
  jar.delete({ name: CHALLENGE_COOKIE, path: '/api/auth' });
  if (!id) return null;
  return consumeChallenge(id, purposes, db);
}
