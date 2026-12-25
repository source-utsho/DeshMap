import { chmod, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fileSender } from './file';
import { codeMessage, codeText } from './message';

// The `file` sender (development and tests only): one JSON file per message in DESHMAP_OUTBOX_DIR,
// named so that names sort by time, as src/lib/auth/testing/e2e.ts readOutbox reads them.
let dir: string;
const env = () => ({ DESHMAP_OUTBOX_DIR: dir, DESHMAP_ORIGIN: 'https://deshmap.example.org' });

afterAll(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe('the file sender', () => {
  it('writes the text as it would be sent', async () => {
    dir = await mkdtemp(join(tmpdir(), 'deshmap-outbox-'));
    const at = new Date('2026-12-25T03:00:00.000Z');
    const result = await fileSender.send(codeMessage('mobile', '+8801700000000', '123456', env()), { env: env(), now: at, fetch });
    expect(result.ok).toBe(true);
    const names = await readdir(dir);
    expect(names).toHaveLength(1);
    const written = JSON.parse(await readFile(join(dir, names[0]), 'utf8'));
    expect(written).toEqual({ way: 'mobile', to: '+8801700000000', text: codeText('123456', 'deshmap.example.org'), at: at.toISOString() });
    expect(written.text.split('\n').at(-1)).toBe('@deshmap.example.org #123456');
    // Only its owner reads it: it holds addresses in clear.
    expect((await stat(join(dir, names[0]))).mode & 0o077).toBe(0);
  });

  it('writes the email with its subject, and names sort by time', async () => {
    const early = new Date('2026-12-25T03:00:01.000Z');
    const late = new Date('2026-12-25T03:00:02.000Z');
    await fileSender.send(codeMessage('email', 'e2e-b@example.com', '222222', env()), { env: env(), now: late, fetch });
    await fileSender.send(codeMessage('email', 'e2e-a@example.com', '111111', env()), { env: env(), now: early, fetch });
    const names = (await readdir(dir)).sort();
    const last = JSON.parse(await readFile(join(dir, names.at(-1)!), 'utf8'));
    expect(last.to).toBe('e2e-b@example.com');
    expect(last.subject).toContain('222222');
    expect(last).not.toHaveProperty('code');
  });

  it('refuses without a folder', async () => {
    const result = await fileSender.send(codeMessage('email', 'e2e-c@example.com', '333333', {}), { env: {}, now: new Date(), fetch });
    expect(result).toEqual({ ok: false, why: 'refused' });
  });
});

// It writes addresses and codes in clear, so it never runs on the live site by accident: in a
// production build it is set up and sends only with DESHMAP_E2E=1 (the e2e server's marker).
describe('the file sender in a production build', () => {
  let own: string;
  beforeAll(async () => {
    own = await mkdtemp(join(tmpdir(), 'deshmap-outbox-prod-'));
  });
  afterAll(async () => {
    if (own) await rm(own, { recursive: true, force: true });
  });
  const message = () => codeMessage('email', 'e2e-p@example.com', '444444', {});

  it('is not set up and refuses without the e2e marker', async () => {
    const prod = { DESHMAP_OUTBOX_DIR: own, NODE_ENV: 'production' };
    expect(fileSender.setUp(prod)).toBe(false);
    expect(fileSender.setUp({ ...prod, DESHMAP_E2E: '0' })).toBe(false);
    expect(await fileSender.send(message(), { env: prod, now: new Date(), fetch })).toEqual({ ok: false, why: 'refused' });
    expect(await readdir(own)).toEqual([]);
  });

  it('works with DESHMAP_E2E=1, and outside production without it', async () => {
    const e2e = { DESHMAP_OUTBOX_DIR: own, NODE_ENV: 'production', DESHMAP_E2E: '1' };
    expect(fileSender.setUp(e2e)).toBe(true);
    expect((await fileSender.send(message(), { env: e2e, now: new Date(), fetch })).ok).toBe(true);
    expect(fileSender.setUp({ DESHMAP_OUTBOX_DIR: own, NODE_ENV: 'development' })).toBe(true);
    expect(fileSender.setUp({ DESHMAP_OUTBOX_DIR: own, NODE_ENV: 'test' })).toBe(true);
  });
});

describe('the outbox folder', () => {
  let open: string;
  afterAll(async () => {
    if (open) await rm(open, { recursive: true, force: true });
  });

  it('is refused, not tightened, when group or others can read it', async () => {
    open = await mkdtemp(join(tmpdir(), 'deshmap-outbox-open-'));
    await chmod(open, 0o755);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const e = { DESHMAP_OUTBOX_DIR: open };
      expect(await fileSender.send(codeMessage('email', 'e2e-o@example.com', '555555', e), { env: e, now: new Date(), fetch })).toEqual({ ok: false, why: 'refused' });
      expect(await readdir(open)).toEqual([]);
      expect((await stat(open)).mode & 0o777).toBe(0o755);
      expect(warn.mock.calls.join(' ')).toMatch(/readable by group or others/);
      expect(warn.mock.calls.join(' ')).not.toContain('555555');
      expect(warn.mock.calls.join(' ')).not.toContain('e2e-o@example.com');
    } finally {
      warn.mockRestore();
    }
  });

  it('a folder it makes is its owner\'s only', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'deshmap-outbox-new-'));
    try {
      const made = join(parent, 'outbox');
      const e = { DESHMAP_OUTBOX_DIR: made };
      expect((await fileSender.send(codeMessage('email', 'e2e-n@example.com', '666666', e), { env: e, now: new Date(), fetch })).ok).toBe(true);
      expect((await stat(made)).mode & 0o077).toBe(0);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });
});
