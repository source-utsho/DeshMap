// Accounts, passkeys, sessions and challenges in deshmap_test (src/test/db.ts).

import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { createIdentity } from '../identity';
import { createContribution, listOwn } from '../contrib/store';
import { addPasskey, adoptDeviceContributions, createAccount, findPasskey, listPasskeys, passkeyUsed, removePasskey, type NewPasskey } from './accounts';
import { adminOfToken, createAdminSessionRow } from './admin';
import { consumeChallenge, insertChallenge } from './challenge';
import { accountOfToken, createSessionRow } from './session';
import { newWebauthnUserId } from './webauthn';

const db = testSql() as unknown as Sql;
const accounts: string[] = [];
const identities: string[] = [];

const passkey = (n: number): NewPasskey => ({
  credentialId: `test-credential-${process.pid}-${Date.now()}-${n}`.replace(/[^A-Za-z0-9_-]/g, '_'),
  publicKey: new Uint8Array([1, 2, 3, n]),
  counter: 0,
  transports: ['internal', 'hybrid'],
  deviceType: 'multiDevice',
  backedUp: true,
  aaguid: null,
});

afterAll(async () => {
  await db`delete from app.contribution where identity_id = any(${identities})`;
  await db`delete from app.account where account_id = any(${accounts})`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await db`delete from app.admin_session where label like 'test-%'`;
  await db.end({ timeout: 5 });
});

describe('accounts and passkeys', () => {
  it('makes an account with its first passkey, adds more, never removes the last', async () => {
    const first = passkey(1);
    const accountId = await createAccount({ displayName: 'রহিম', webauthnUserId: newWebauthnUserId(), passkey: first }, db);
    accounts.push(accountId);
    const found = await findPasskey(first.credentialId, db);
    expect(found).toMatchObject({ accountId, counter: 0, transports: ['internal', 'hybrid'] });
    expect([...found!.publicKey]).toEqual([1, 2, 3, 1]);

    expect(await removePasskey(accountId, first.credentialId, db)).toBe('last');
    const second = passkey(2);
    await addPasskey(accountId, second, db);
    expect((await listPasskeys(accountId, db)).map((p) => p.credentialId)).toEqual([first.credentialId, second.credentialId]);
    expect(await removePasskey(accountId, 'no-such-credential-id', db)).toBe('not_found');
    expect(await removePasskey(accountId, first.credentialId, db)).toBe('removed');
    expect(await findPasskey(first.credentialId, db)).toBeNull();

    await passkeyUsed(second.credentialId, 7, false, db);
    expect((await findPasskey(second.credentialId, db))?.counter).toBe(7);
    // The same credential cannot belong to two accounts.
    await expect(addPasskey(accountId, second, db)).rejects.toMatchObject({ code: '23505' });
  });

  it('adopts the device’s earlier contributions when it signs in', async () => {
    const identityId = (await createIdentity(db)).identityId;
    identities.push(identityId);
    const accountId = await createAccount({ displayName: 'Karim', webauthnUserId: newWebauthnUserId(), passkey: passkey(3) }, db);
    accounts.push(accountId);
    const id = await createContribution({ identityId, accountId: null, recordId: 'T-9000000003', item: { kind: 'report', category: 'other', text: 'x' } }, db);
    expect(await adoptDeviceContributions(identityId, accountId, db)).toBe(1);
    // Seen from another device of the same account.
    const fromElsewhere = await listOwn({ identityId: null, accountId }, {}, db);
    expect(fromElsewhere.map((c) => c.id)).toEqual([id]);
  });
});

describe('sessions', () => {
  it('signs in by token hash until the session ends', async () => {
    const accountId = await createAccount({ displayName: 'Session test', webauthnUserId: newWebauthnUserId(), passkey: passkey(4) }, db);
    accounts.push(accountId);
    const identityId = (await createIdentity(db)).identityId;
    identities.push(identityId);
    const token = await createSessionRow(accountId, identityId, db);
    expect((await accountOfToken(token, db))?.displayName).toBe('Session test');
    const [row] = await db<{ token_hash: string; identity_id: string }[]>`select token_hash, identity_id from app.session where account_id = ${accountId}`;
    expect(row.token_hash).not.toBe(token);
    expect(row.identity_id).toBe(identityId);
    await db`update app.session set expires_at = now() - interval '1 second' where account_id = ${accountId}`;
    expect(await accountOfToken(token, db)).toBeNull();
    expect(await accountOfToken('x'.repeat(43), db)).toBeNull();
  });

  it('moderator sessions are separate and expire', async () => {
    const token = await createAdminSessionRow('test-mod', db);
    expect(await adminOfToken(token, db)).toEqual({ label: 'test-mod' });
    await db`update app.admin_session set expires_at = now() - interval '1 second' where label = 'test-mod'`;
    expect(await adminOfToken(token, db)).toBeNull();
  });
});

describe('challenges', () => {
  it('answers a challenge once, for its own purpose, before it expires', async () => {
    const ceremony = { purpose: 'login' as const, challenge: 'abc', accountId: null, webauthnUserId: null, displayName: null };
    const id = await insertChallenge(ceremony, db);
    expect(await consumeChallenge(id, ['register'], db)).toBeNull();
    // The wrong purpose used it up too: a challenge is never tried twice.
    expect(await consumeChallenge(id, ['login'], db)).toBeNull();

    const again = await insertChallenge(ceremony, db);
    expect(await consumeChallenge(again, ['login'], db)).toMatchObject({ purpose: 'login', challenge: 'abc' });
    expect(await consumeChallenge(again, ['login'], db)).toBeNull();

    const old = await insertChallenge(ceremony, db);
    await db`update app.auth_challenge set expires_at = now() - interval '1 second' where challenge_id = ${old}`;
    expect(await consumeChallenge(old, ['login'], db)).toBeNull();
  });
});
