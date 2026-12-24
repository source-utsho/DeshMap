import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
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
