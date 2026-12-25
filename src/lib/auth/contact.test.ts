import { randomBytes, randomInt } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  KEY_VERSION,
  contactKeys,
  lock,
  markOf,
  maskEmail,
  maskMobile,
  normaliseDetail,
  normaliseEmail,
  normaliseFacebookId,
  normaliseMobile,
  sealDetail,
  unlock,
} from './contact';

// A key made at random for each run: no mark in a test can equal a real person's.
const keys = contactKeys(randomBytes(32).toString('hex'));
const other = contactKeys(randomBytes(32).toString('hex'));

// Numbers made at random for each run, never a fixed one that could be somebody's: the operator
// digit `op` and the eight digits after it.
const op = String(randomInt(3, 10));
const rest = String(randomInt(0, 1e8)).padStart(8, '0');
const local = `01${op}${rest}`; // as people write it
const full = `+8801${op}${rest}`; // the normal form
const bangla = (digits: string) => digits.replace(/\d/g, (d) => String.fromCharCode(0x09e6 + Number(d)));

describe('normaliseEmail', () => {
  it('trims, lower-cases and keeps dots and plus-tags', () => {
    expect(normaliseEmail('  Some.One+News@Example.COM ')).toBe('some.one+news@example.com');
  });

  it('writes the same letters the same way (NFC)', () => {
    expect(normaliseEmail('josé@example.com')).toBe('josé@example.com');
  });

  it('lower-cases before NFC, so a second pass changes nothing', () => {
    // "İ" lower-cases to i + a combining dot; "Ǆ" to "ǆ"; the decomposed "é" and "Å" compose.
    for (const odd of ['A@Ǆ.com', 'İ@example.com', 'JOSÉ@example.com', 'Å@example.com', 'ǅ@ǅ.com', 'Σ@example.com', 'ẞ@example.com']) {
      const once = normaliseEmail(odd);
      expect(once, odd).not.toBeNull();
      expect(normaliseEmail(once!), odd).toBe(once);
      expect(once, odd).toBe(once!.normalize('NFC'));
    }
    expect(normaliseEmail('JOSÉ@Example.com')).toBe('josé@example.com');
  });

  it('refuses what is not an address', () => {
    for (const bad of ['', 'someone', 'someone@', '@example.com', 'a b@example.com', 'a@b', 'a@@example.com', `${'x'.repeat(250)}@example.com`]) {
      expect(normaliseEmail(bad), bad).toBeNull();
    }
  });
});

describe('normaliseMobile', () => {
  it('accepts the usual ways of writing a Bangladesh mobile number', () => {
    const spaced = ` ${local.slice(0, 3)} ${local.slice(3, 7)} ${local.slice(7)} `;
    const dashed = `+880 ${local.slice(1, 5)}-${local.slice(5)}`;
    for (const given of [local, `88${local}`, full, dashed, `(+880) ${local.slice(1)}`, bangla(local), `+${bangla(full.slice(1))}`, spaced]) {
      expect(normaliseMobile(given), given).toBe(full);
    }
  });

  it('takes operator digits 3 to 9', () => {
    for (const d of '3456789') expect(normaliseMobile(`01${d}${rest}`)).toBe(`+8801${d}${rest}`);
    for (const d of '012') expect(normaliseMobile(`01${d}${rest}`)).toBeNull();
  });

  it('refuses other numbers', () => {
    for (const bad of ['', local.slice(0, -1), `${local}1`, `02${op}${rest}`, `+44${local}`, `+880${local}`, `${local.slice(0, 5)}abc${local.slice(8)}`, local.slice(1)]) {
      expect(normaliseMobile(bad), bad).toBeNull();
    }
  });
});

describe('normaliseFacebookId', () => {
  it('takes the app-scoped id as given, digits only', () => {
    expect(normaliseFacebookId('1234567890123456')).toBe('1234567890123456');
    expect(normaliseFacebookId(' 12345 ')).toBeNull();
    expect(normaliseFacebookId('12a45')).toBeNull();
    expect(normaliseFacebookId('')).toBeNull();
  });

  it('refuses a leading zero: real ids have none, and "0123" and "123" would be two marks', () => {
    expect(normaliseFacebookId('0123')).toBeNull();
    expect(normaliseFacebookId('0')).toBeNull();
    expect(normaliseFacebookId('123')).toBe('123');
    expect(normaliseFacebookId('1000000000')).toBe('1000000000');
  });

  it('is what normaliseDetail picks per way', () => {
    expect(normaliseDetail('email', 'A@Example.com')).toBe('a@example.com');
    expect(normaliseDetail('mobile', local)).toBe(full);
    expect(normaliseDetail('facebook', '987654321')).toBe('987654321');
  });
});

describe('masks', () => {
  it('shows the first letter and the domain of an email', () => {
    expect(maskEmail('rahim@example.com')).toBe('r•••@example.com');
    expect(maskEmail('a@example.com')).toBe('a•••@example.com');
  });

  it('keeps a long domain within 80 characters', () => {
    const masked = maskEmail(`ab@${'d'.repeat(120)}.example.com`);
    expect([...masked].length).toBeLessThanOrEqual(80);
    expect(masked.startsWith('a•••@')).toBe(true);
  });

  it('shows 01 and the last two digits of a number', () => {
    expect(maskMobile(full)).toBe(`01•••••••${full.slice(-2)}`);
  });
});

describe('contactKeys', () => {
  it('refuses a missing or weak secret', () => {
    expect(() => contactKeys(undefined)).toThrow(/DESHMAP_CONTACT_KEY/);
    // Also when this process has a good key of its own: the caller asked about another settings set.
    const before = process.env.DESHMAP_CONTACT_KEY;
    process.env.DESHMAP_CONTACT_KEY = 'ab'.repeat(32);
    try {
      expect(() => contactKeys(undefined)).toThrow(/DESHMAP_CONTACT_KEY/);
      expect(contactKeys().version).toBe(KEY_VERSION);
    } finally {
      if (before === undefined) delete process.env.DESHMAP_CONTACT_KEY;
      else process.env.DESHMAP_CONTACT_KEY = before;
    }
    expect(() => contactKeys('abc')).toThrow(/DESHMAP_CONTACT_KEY/);
    expect(() => contactKeys('g'.repeat(64))).toThrow(/DESHMAP_CONTACT_KEY/);
  });

  it('derives two different keys, neither of them the secret', () => {
    const secret = randomBytes(32).toString('hex');
    const k = contactKeys(secret);
    expect(k.version).toBe(KEY_VERSION);
    expect(k.mark.length).toBe(32);
    expect(k.lock.length).toBe(32);
    expect(k.mark.equals(k.lock)).toBe(false);
    expect(k.mark.equals(Buffer.from(secret, 'hex'))).toBe(false);
    expect(k.lock.equals(Buffer.from(secret, 'hex'))).toBe(false);
  });

  it('reads the process settings by default', () => {
    const before = process.env.DESHMAP_CONTACT_KEY;
    try {
      process.env.DESHMAP_CONTACT_KEY = randomBytes(32).toString('hex');
      expect(contactKeys().mark.length).toBe(32);
    } finally {
      if (before === undefined) delete process.env.DESHMAP_CONTACT_KEY;
      else process.env.DESHMAP_CONTACT_KEY = before;
    }
  });
});

describe('markOf', () => {
  it('is 43 base64url characters, the same each time, and per way', () => {
    const a = markOf('email', 'someone@example.com', keys);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(markOf('email', 'someone@example.com', keys)).toBe(a);
    expect(markOf('facebook', 'someone@example.com', keys)).not.toBe(a);
    expect(markOf('email', 'someone@example.com', other)).not.toBe(a);
  });

  it('is not a plain hash of the detail', () => {
    const a = markOf('mobile', full, keys);
    expect(a).not.toContain(rest);
  });
});

describe('lock and unlock', () => {
  const email = 'someone@example.com';

  it('gives the value back', () => {
    expect(unlock('email', lock('email', email, keys), keys)).toBe(email);
    const position = JSON.stringify({ lat: 23.5, lng: 90.25, accuracy: 30, at: '2026-12-25T00:00:00Z' });
    expect(unlock('position', lock('position', position, keys), keys)).toBe(position);
  });

  it('locks one value differently each time (a fresh nonce)', () => {
    const a = lock('email', email, keys);
    const b = lock('email', email, keys);
    expect(a.equals(b)).toBe(false);
    expect(a.subarray(1, 13).equals(b.subarray(1, 13))).toBe(false);
  });

  it('starts with the key version, then a 96-bit nonce, and ends with a 128-bit tag', () => {
    const blob = lock('email', email, keys);
    expect(blob[0]).toBe(KEY_VERSION);
    expect(blob.length).toBe(1 + 12 + Buffer.byteLength(email) + 16);
  });

  it('holds no part of the value in clear', () => {
    const blob = lock('email', email, keys);
    expect(blob.includes(Buffer.from('someone'))).toBe(false);
    expect(blob.toString('latin1')).not.toContain('example');
  });

  it('fails when any byte is changed', () => {
    const blob = lock('mobile', full, keys);
    for (let i = 0; i < blob.length; i++) {
      const bad = Buffer.from(blob);
      bad[i] ^= 0x01;
      expect(() => unlock('mobile', bad, keys), `byte ${i}`).toThrow();
    }
  });

  it('fails for another kind or another key', () => {
    const blob = lock('email', email, keys);
    expect(() => unlock('mobile', blob, keys)).toThrow();
    expect(() => unlock('position', blob, keys)).toThrow();
    expect(() => unlock('email', blob, other)).toThrow();
  });

  it('fails for a cut or empty value', () => {
    const blob = lock('email', email, keys);
    expect(() => unlock('email', blob.subarray(0, blob.length - 1), keys)).toThrow();
    expect(() => unlock('email', Buffer.alloc(0), keys)).toThrow();
  });

  it('refuses a value too long for the column', () => {
    expect(() => lock('email', 'x'.repeat(300), keys)).toThrow();
    expect(() => lock('email', '', keys)).toThrow();
  });
});

describe("a photo's exact spot (network step 3, C14)", () => {
  const spot = JSON.stringify({ lat: 23.5, lng: 90.25, accuracy: 30, at: 1_700_000_000_000 });
  const id = 'AAAAAAAAAAAAAAAAAAAA_-';
  const otherId = 'AAAAAAAAAAAAAAAAAAAA_A';
  const badId = /^lock: a photo's id is 22 characters of base64url$/;

  it('opens under its own photo and no other', () => {
    const blob = lock({ kind: 'photo', id }, spot, keys);
    expect(unlock({ kind: 'photo', id }, blob, keys)).toBe(spot);
    expect(() => unlock({ kind: 'photo', id: otherId }, blob, keys)).toThrow();
    expect(() => unlock({ kind: 'photo', id }, blob, other)).toThrow();
  });

  it("never opens as a member's position, nor a member's position as a photo's", () => {
    expect(() => unlock('position', lock({ kind: 'photo', id }, spot, keys), keys)).toThrow();
    expect(() => unlock({ kind: 'photo', id }, lock('position', spot, keys), keys)).toThrow();
  });

  it('fails when any byte is changed', () => {
    const blob = lock({ kind: 'photo', id }, spot, keys);
    for (let i = 0; i < blob.length; i++) {
      const bad = Buffer.from(blob);
      bad[i] ^= 0x01;
      expect(() => unlock({ kind: 'photo', id }, bad, keys), `byte ${i}`).toThrow();
    }
  });

  it('refuses an id that is not 22 characters of base64url, without repeating it', () => {
    const blob = lock({ kind: 'photo', id }, spot, keys);
    for (const bad of ['', id.slice(1), `${id}A`, `${id.slice(1)}+`, `${id.slice(1)}:`, `${id}\n`, `${id.slice(1)}\n`]) {
      expect(() => lock({ kind: 'photo', id: bad }, spot, keys), JSON.stringify(bad)).toThrow(badId);
      expect(() => unlock({ kind: 'photo', id: bad }, blob, keys), JSON.stringify(bad)).toThrow(badId);
    }
  });

  it('asks for the id on a photo and refuses it on the other kinds, in the types and when run', () => {
    // @ts-expect-error a photo without its id
    expect(() => lock('photo', spot, keys)).toThrow(badId);
    // @ts-expect-error a photo without its id
    expect(() => lock({ kind: 'photo' }, spot, keys)).toThrow(badId);
    // @ts-expect-error an email with one
    expect(() => lock({ kind: 'email', id }, 'someone@example.com', keys)).toThrow(/^lock: only a photo/);
    // @ts-expect-error a member's position with one
    expect(() => unlock({ kind: 'position', id }, lock('position', spot, keys), keys)).toThrow(/^lock: only a photo/);
  });
});

describe('what step 2 stored still opens', () => {
  // Locked by the code as it was before a photo's id came in (25 December 2026), with a made-up key.
  // The values are made up too: no mobile number has the operator digit 0.
  const old = contactKeys('0123456789abcdef'.repeat(4));
  const stored = [
    ['email', 'someone@example.com', 'AfQomUi14PSXOJOAm6MNUafjhcInvnNhqc3DxkP4ZUHZ5drt_taP-qEVQrN4BIwx'],
    ['mobile', '+8801000000000', 'AXUM5sfQjMXGvdOWxanjUKFm3dgBZep2PVD6QU2Ftik3s7vqnUgJ6dVOaA'],
    ['facebook', '1234567890', 'AX-TBj9uQJHZd5V9xHk-u2GTH91zLPFORMb9nHbk4tHMgtTlI-Rg'],
    ['position', '{"lat":23.5,"lng":90.25,"accuracy":30,"at":1700000000000}', 'ATVncbiBddg8kDw4qsHukvG3og0OFuKAiGuzpKuQSLYdQlZbOMheeqg9i7LnexKAzZnscv2YVKx0oKDzC_k4Xflw_g2_M-cTQTQsQkoVxpHWVccAhf0'],
  ] as const;

  it.each(stored)('%s', (kind, value, locked) => {
    expect(unlock(kind, Buffer.from(locked, 'base64url'), old)).toBe(value);
  });
});

describe('sealDetail', () => {
  it('gives the mark, the locked form and the mask, never the detail', () => {
    const sealed = sealDetail('mobile', full, keys);
    expect(sealed).toEqual({ way: 'mobile', mark: markOf('mobile', full, keys), locked: expect.any(Buffer), masked: `01•••••••${full.slice(-2)}` });
    expect(unlock('mobile', sealed.locked, keys)).toBe(full);
    expect(JSON.stringify({ ...sealed, locked: sealed.locked.toString('base64') })).not.toContain(local.slice(1));
  });

  it('has no mask for Facebook', () => {
    expect(sealDetail('facebook', '1234567890', keys).masked).toBeNull();
  });
});
