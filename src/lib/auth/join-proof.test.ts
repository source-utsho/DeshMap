import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { contactKeys, sealDetail } from './contact';
import { JOIN_SECONDS, joinProofValue, readJoinProof, type JoinProof } from './join-proof';

// The dm_join cookie (PLAN §2 d): after a right code for an unknown address, it proves to
// join/finish which way was proved, for 15 minutes, without the detail in clear.
const contact = contactKeys(randomBytes(32).toString('hex'));
const key = randomBytes(32);
const email = `e2e-${randomBytes(4).toString('hex')}@example.com`;
const proof = (): JoinProof => {
  const s = sealDetail('email', email, contact);
  return { way: s.way, mark: s.mark, masked: s.masked, locked: s.locked };
};

describe('the join proof', () => {
  const now = new Date('2026-12-25T03:00:00Z');

  it('reads back what was written, within 15 minutes', () => {
    const p = proof();
    const value = joinProofValue(p, { key, now });
    const back = readJoinProof(value, { key, now: new Date(now.getTime() + (JOIN_SECONDS - 1) * 1000) });
    expect(back).not.toBeNull();
    expect(back!.way).toBe('email');
    expect(back!.mark).toBe(p.mark);
    expect(back!.masked).toBe(p.masked);
    expect(Buffer.from(back!.locked).equals(p.locked)).toBe(true);
    expect(JOIN_SECONDS).toBe(900);
  });

  it('holds a mobile number and a Facebook identity too', () => {
    const mobile = sealDetail('mobile', '+8801700000000', contact);
    expect(readJoinProof(joinProofValue(mobile, { key, now }), { key, now })?.masked).toBe('01•••••••00');
    const fb = sealDetail('facebook', '1234567890', contact);
    expect(readJoinProof(joinProofValue(fb, { key, now }), { key, now })?.masked).toBeNull();
  });

  it('is dead after 15 minutes', () => {
    const value = joinProofValue(proof(), { key, now });
    expect(readJoinProof(value, { key, now: new Date(now.getTime() + JOIN_SECONDS * 1000 + 1) })).toBeNull();
  });

  it('refuses a changed value, another key, nonsense and a value too long', () => {
    const value = joinProofValue(proof(), { key, now });
    const i = 10;
    const changed = value.slice(0, i) + (value[i] === 'A' ? 'B' : 'A') + value.slice(i + 1);
    expect(readJoinProof(changed, { key, now })).toBeNull();
    expect(readJoinProof(value, { key: randomBytes(32), now })).toBeNull();
    expect(readJoinProof(undefined, { key, now })).toBeNull();
    expect(readJoinProof('', { key, now })).toBeNull();
    expect(readJoinProof('abc.def', { key, now })).toBeNull();
    expect(readJoinProof(`${'A'.repeat(3000)}.x`, { key, now })).toBeNull();
  });

  it('never holds the detail in clear', () => {
    const value = joinProofValue(proof(), { key, now });
    const decoded = Buffer.from(value.split('.')[0], 'base64url').toString('utf8');
    expect(value).not.toContain(email);
    expect(decoded).not.toContain(email);
    expect(decoded).not.toContain(email.split('@')[0]);
  });

  it('says which sender carried the code it was made from (C16 A1)', () => {
    const value = joinProofValue({ ...proof(), provedBy: 'alphasms' }, { key, now });
    expect(readJoinProof(value, { key, now })?.provedBy).toBe('alphasms');
    expect(readJoinProof(joinProofValue({ ...proof(), provedBy: 'facebook' }, { key, now }), { key, now })?.provedBy).toBe('facebook');
  });

  it('a proof made before it said so (no sender) is read as proved by the screen, never as real', () => {
    const value = joinProofValue(proof(), { key, now });
    const body = JSON.parse(Buffer.from(value.split('.')[0], 'base64url').toString('utf8'));
    expect(body).not.toHaveProperty('t');
    expect(readJoinProof(value, { key, now })?.provedBy).toBe('screen');
  });

  it('a sender that is not a plain word makes the proof unreadable', () => {
    expect(readJoinProof(joinProofValue({ ...proof(), provedBy: 'Not a word' }, { key, now }), { key, now })).toBeNull();
  });

  it('fits in a cookie with the longest locked email', () => {
    const long = `${'a'.repeat(64)}@${'b'.repeat(180)}.example.com`;
    const s = sealDetail('email', long, contact);
    expect(joinProofValue(s, { key, now }).length).toBeLessThan(1600);
  });
});
