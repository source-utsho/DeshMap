import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileSender } from './file';
import { codeEmail, codeMessage, codeText, oneSmsSegment, smsHost } from './message';
import { postmarkSender } from './postmark';
import { screenSender } from './screen';

// B12: the text is one message long, in plain letters, names DeshMap, says DeshMap never asks for
// the code by phone, ends with the line Chrome on Android reads (@host #code), and holds no link.
// The email says the same in Bangla and English. Nothing writes a code to a log (B28).
const code = '493817';
const host = 'deshmap.example.org';

describe('the text message', () => {
  const text = codeText(code, host);

  it('is one segment of plain letters', () => {
    expect(oneSmsSegment(text)).toBe(true);
    expect(text).toMatch(/^[\x20-\x7E\n]+$/);
    expect(text.length).toBeLessThanOrEqual(160);
  });

  it('says the code is for DeshMap and that DeshMap never asks for it by phone', () => {
    expect(text.split('\n')[0]).toBe(`DeshMap code: ${code}. Valid for 10 minutes. DeshMap never asks for this code by phone.`);
  });

  it('ends with the line Chrome reads, after an empty line', () => {
    const lines = text.split('\n');
    expect(lines.at(-1)).toBe(`@${host} #${code}`);
    expect(lines.at(-2)).toBe('');
  });

  it('holds no link', () => {
    expect(text).not.toMatch(/https?:|:\/\/|www\./i);
  });

  it('one segment means GSM letters only and at most 160 of them', () => {
    expect(oneSmsSegment('a'.repeat(160))).toBe(true);
    expect(oneSmsSegment('a'.repeat(161))).toBe(false);
    expect(oneSmsSegment('কোড 123456')).toBe(false);
    expect(oneSmsSegment('code ‘123456’')).toBe(false);
  });
});

describe('the text message and the length of the host', () => {
  const hostOf = (n: number) => `${'a'.repeat(n - '.example.org'.length)}.example.org`;

  it('is one segment, in the full wording, for any host of up to 40 letters', () => {
    for (let n = 12; n <= 40; n++) {
      const text = codeText(code, hostOf(n));
      expect(oneSmsSegment(text), `host of ${n}`).toBe(true);
      expect(text.split('\n')[0]).toBe(`DeshMap code: ${code}. Valid for 10 minutes. DeshMap never asks for this code by phone.`);
    }
  });

  it('with a longer host drops to shorter wording, and the last line stays whole', () => {
    for (const n of [64, 80, 92, 93, 100, 120, 129]) {
      const h = hostOf(n);
      const text = codeText(code, h);
      expect(oneSmsSegment(text), `host of ${n}`).toBe(true);
      expect(text.split('\n').at(-1)).toBe(`@${h} #${code}`);
      expect(text.split('\n').at(-2)).toBe('');
      expect(text).toContain(`DeshMap code: ${code}`);
    }
    // Shorter wording only when the full one does not fit.
    expect(codeText(code, hostOf(63)).split('\n')[0]).toMatch(/Valid for 10 minutes/);
    expect(codeText(code, hostOf(64)).split('\n')[0]).not.toMatch(/Valid for 10 minutes/);
  });

  it('with a host too long for any wording is still a message with the line Chrome reads', () => {
    const h = hostOf(200);
    const text = codeText(code, h);
    expect(text).toBe(`DeshMap code: ${code}\n\n@${h} #${code}`);
  });
});

describe('the host on the last line', () => {
  it('is the host of the site address, with no scheme, port or path', () => {
    expect(smsHost('https://deshmap.example.org')).toBe('deshmap.example.org');
    expect(smsHost('https://deshmap.example.org/')).toBe('deshmap.example.org');
    expect(smsHost('http://127.0.0.1:3242')).toBe('127.0.0.1');
    expect(smsHost('https://Deshmap.Example.org:443/x?y=1')).toBe('deshmap.example.org');
  });

  it('is localhost when the site address is missing or not one', () => {
    expect(smsHost(undefined)).toBe('localhost');
    expect(smsHost('not an address')).toBe('localhost');
  });
});

describe('the email', () => {
  const email = codeEmail(code);

  it('says the same in Bangla and English', () => {
    expect(email.text).toContain(`আপনার DeshMap কোড: ${code}`);
    expect(email.text).toContain(`Your DeshMap code: ${code}`);
    expect(email.text).toMatch(/DeshMap কখনো ফোন করে এই কোড চায় না/);
    expect(email.text).toMatch(/DeshMap never asks for this code by phone/);
    expect(email.text).toMatch(/১০ মিনিট/);
    expect(email.text).toMatch(/10 minutes/);
    expect(email.subject).toContain(code);
    expect(email.subject).toMatch(/DeshMap/);
  });

  it('holds no link', () => {
    expect(`${email.subject}\n${email.text}`).not.toMatch(/https?:|:\/\/|www\.|<a\b|href/i);
  });
});

describe('codeMessage', () => {
  it('is the text for a number and the email for an address', () => {
    const env = { DESHMAP_ORIGIN: 'https://deshmap.example.org' };
    const sms = codeMessage('mobile', '+8801700000000', code, env);
    expect(sms).toEqual({ way: 'mobile', to: '+8801700000000', text: codeText(code, 'deshmap.example.org'), code });
    const mail = codeMessage('email', 'e2e-x@example.com', code, env);
    expect(mail.subject).toBe(codeEmail(code).subject);
    expect(mail.text).toBe(codeEmail(code).text);
  });
});

describe('nothing logs a code', () => {
  let dir: string | null = null;
  afterEach(async () => {
    vi.restoreAllMocks();
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it('while making and sending messages by every sender', async () => {
    const seen: string[] = [];
    const record = (...args: unknown[]) => void seen.push(args.map(String).join(' '));
    for (const level of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) vi.spyOn(console, level).mockImplementation(record);
    const out = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => (seen.push(String(chunk)), true));
    const err = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => (seen.push(String(chunk)), true));

    dir = await mkdtemp(join(tmpdir(), 'deshmap-outbox-'));
    const env = { DESHMAP_OUTBOX_DIR: dir, DESHMAP_PREVIEW_KEY: 'k', DESHMAP_POSTMARK_TOKEN: randomBytes(8).toString('hex'), DESHMAP_EMAIL_FROM: 'codes@example.com' };
    const now = new Date();
    const mail = codeMessage('email', 'e2e-log@example.com', code, env);
    const sms = codeMessage('mobile', '+8801700000000', code, env);
    await fileSender.send(mail, { env, now, fetch });
    await screenSender.send(sms, { env, now, fetch });
    const failing = (async () => new Response('{"ErrorCode":500,"Message":"no"}', { status: 500 })) as typeof fetch;
    await postmarkSender.send(mail, { env, now, fetch: failing });
    const throwing = (async () => {
      throw new Error('network down');
    }) as typeof fetch;
    await postmarkSender.send(mail, { env, now, fetch: throwing });

    out.mockRestore();
    err.mockRestore();
    expect(seen.join('\n')).not.toContain(code);
  });
});
