// Accounts and their passkeys in app.account / app.passkey (db/migrations/100_accounts.sql).

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import { newIdentityId } from '../identity/token';

export interface NewPasskey {
  credentialId: string;
  publicKey: Uint8Array;
  counter: number;
  transports: string[];
  deviceType: 'singleDevice' | 'multiDevice';
  backedUp: boolean;
  aaguid: string | null;
}

export interface StoredPasskey {
  credentialId: string;
  accountId: string;
  publicKey: Uint8Array;
  counter: number;
  transports: string[];
}

export interface PasskeyInfo {
  credentialId: string;
  deviceType: 'singleDevice' | 'multiDevice';
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

async function insertPasskey(accountId: string, p: NewPasskey, db: Sql): Promise<void> {
  await db`insert into app.passkey (credential_id, account_id, public_key, counter, transports, device_type, backed_up, aaguid, last_used_at)
           values (${p.credentialId}, ${accountId}, ${Buffer.from(p.publicKey)}, ${p.counter}, ${p.transports}, ${p.deviceType}, ${p.backedUp}, ${p.aaguid}, now())`;
}

/** A new account with its first passkey, in one transaction. */
export async function createAccount(input: { displayName: string; webauthnUserId: string; passkey: NewPasskey }, db: Sql = defaultSql): Promise<string> {
  const accountId = newIdentityId();
  await db.begin(async (tx) => {
    await tx`insert into app.account (account_id, display_name, webauthn_user_id) values (${accountId}, ${input.displayName}, ${input.webauthnUserId})`;
    await insertPasskey(accountId, input.passkey, tx as unknown as Sql);
  });
  return accountId;
}

export async function addPasskey(accountId: string, passkey: NewPasskey, db: Sql = defaultSql): Promise<void> {
  await insertPasskey(accountId, passkey, db);
}

export async function findPasskey(credentialId: string, db: Sql = defaultSql): Promise<StoredPasskey | null> {
  if (credentialId.length < 16 || credentialId.length > 1400) return null;
  const [row] = await db<{ credential_id: string; account_id: string; public_key: Buffer; counter: string; transports: string[] }[]>`
    select credential_id, account_id, public_key, counter::text as counter, transports from app.passkey where credential_id = ${credentialId}`;
  return row ? { credentialId: row.credential_id, accountId: row.account_id, publicKey: new Uint8Array(row.public_key), counter: Number(row.counter), transports: row.transports } : null;
}

export async function passkeyUsed(credentialId: string, counter: number, backedUp: boolean, db: Sql = defaultSql): Promise<void> {
  await db`update app.passkey set counter = ${counter}, backed_up = ${backedUp}, last_used_at = now() where credential_id = ${credentialId}`;
}

export async function listPasskeys(accountId: string, db: Sql = defaultSql): Promise<PasskeyInfo[]> {
  const rows = await db<{ credential_id: string; device_type: 'singleDevice' | 'multiDevice'; backed_up: boolean; created_at: Date; last_used_at: Date | null }[]>`
    select credential_id, device_type, backed_up, created_at, last_used_at from app.passkey where account_id = ${accountId} order by created_at`;
  return rows.map((r) => ({ credentialId: r.credential_id, deviceType: r.device_type, backedUp: r.backed_up, createdAt: r.created_at.toISOString(), lastUsedAt: r.last_used_at?.toISOString() ?? null }));
}

export async function webauthnUserIdOf(accountId: string, db: Sql = defaultSql): Promise<string> {
  const [row] = await db<{ webauthn_user_id: string }[]>`select webauthn_user_id from app.account where account_id = ${accountId}`;
  return row.webauthn_user_id;
}

export async function passkeyIdsOf(accountId: string, db: Sql = defaultSql): Promise<{ id: string; transports: string[] }[]> {
  const rows = await db<{ credential_id: string; transports: string[] }[]>`select credential_id, transports from app.passkey where account_id = ${accountId}`;
  return rows.map((r) => ({ id: r.credential_id, transports: r.transports }));
}

/**
 * Removes one passkey of an account. The last way in stays: without it nobody could ever sign in
 * to the account again, and its contributions would have no owner who can see them. "The last
 * way" is one rule over passkeys and contact ways (network step 2, PLAN §2 o): a passkey goes only
 * while passkeys + ways is at least 2. The account row is locked first, as `removeWay` does
 * (./ways.ts), so a passkey and a way removed at the same moment cannot both go. An account with
 * no way rows (every account made before step 2) is answered as before. A blocked account changes
 * none of its ways (PLAN §2 o), passkeys included; `allowBlocked` keeps step 1's behaviour for the
 * address while the sign-up switch is off.
 */
export async function removePasskey(
  accountId: string,
  credentialId: string,
  db: Sql = defaultSql,
  { allowBlocked = false }: { allowBlocked?: boolean } = {},
): Promise<'removed' | 'last' | 'not_found' | 'blocked'> {
  return db.begin(async (tx) => {
    const [account] = await tx<{ blocked: boolean }[]>`select blocked_at is not null as blocked from app.account where account_id = ${accountId} for update`;
    if (!account) return 'not_found' as const;
    const rows = await tx<{ credential_id: string }[]>`select credential_id from app.passkey where account_id = ${accountId}`;
    if (!rows.some((r) => r.credential_id === credentialId)) return 'not_found' as const;
    if (account.blocked && !allowBlocked) return 'blocked' as const;
    const [{ ways }] = await tx<{ ways: number }[]>`select count(*)::int as ways from app.account_way where account_id = ${accountId}`;
    if (rows.length + ways < 2) return 'last' as const;
    await tx`delete from app.passkey where account_id = ${accountId} and credential_id = ${credentialId}`;
    return 'removed' as const;
  });
}

/** Contributions made from this device before it signed in become the account's (they stay the author's). */
export async function adoptDeviceContributions(identityId: string, accountId: string, db: Sql = defaultSql): Promise<number> {
  const result = await db`update app.contribution set account_id = ${accountId} where identity_id = ${identityId} and account_id is null`;
  return result.count;
}

export async function renameAccount(accountId: string, displayName: string, db: Sql = defaultSql): Promise<void> {
  await db`update app.account set display_name = ${displayName} where account_id = ${accountId}`;
}
