import { describe, expect, it } from 'vitest';
import { auditFileName, claimFiles, parseFileName, queueFileName } from './files';

describe('file names', () => {
  const t = new Date('2026-12-11T08:05:00Z'); // 14:05 in Dhaka
  it('carry the kind, the Dhaka time, a number and the reader’s half', () => {
    expect(queueFileName('multi', t, 3, 'b')).toBe('loc-queue-multi-20261211-1405-003-b.jsonl');
    expect(auditFileName('site', t, 1)).toBe('loc-audit-site-20261211-1405-001.jsonl');
  });
  it('read back into the label a session’s answers are stored under', () => {
    expect(parseFileName('loc-queue-site-20261211-1405-001-a.jsonl')).toEqual({ file: 'queue', kind: 'site', label: 'loc-queue-site-20261211-1405-001-a', pair: 'site-20261211-1405-001', half: 'a' });
    expect(parseFileName('loc-audit-stretch-20261211-1405-001.jsonl')?.half).toBeNull();
    for (const bad of ['loc-queue-site-20261211-1405-001.jsonl', 'loc-audit-site-20261211-1405-001-a.jsonl', 'loc-queue-road-20261211-1405-001-a.jsonl', 'x.jsonl'])
      expect(parseFileName(bad), bad).toBeNull();
  });
});

describe('claimFiles', () => {
  it('takes the next free number and never overwrites a file (two exports in one minute; independent check of L4)', async () => {
    const { mkdtemp, readFile, writeFile, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'loc-claim-'));
    try {
      const stamp = new Date('2026-12-11T08:05:00Z');
      const pair = (k: number) => [queueFileName('site', stamp, k, 'a'), queueFileName('site', stamp, k, 'b')];
      const first = await claimFiles(dir, pair);
      expect(first.n).toBe(1);
      await writeFile(join(dir, first.names[0]), 'first\n');
      expect((await claimFiles(dir, pair)).n).toBe(2);
      // a half left over from elsewhere blocks its number as a whole
      await writeFile(join(dir, queueFileName('site', stamp, 3, 'b')), 'stray\n');
      expect((await claimFiles(dir, pair)).names).toEqual(pair(4));
      expect(await readFile(join(dir, first.names[0]), 'utf8')).toBe('first\n');
      expect(await readFile(join(dir, queueFileName('site', stamp, 3, 'b')), 'utf8')).toBe('stray\n');
      await expect(readFile(join(dir, queueFileName('site', stamp, 3, 'a')), 'utf8')).rejects.toThrow(/ENOENT/);
      // concurrent claims get different numbers
      const many = await Promise.all([1, 2, 3, 4].map(() => claimFiles(dir, (k) => [auditFileName('site', stamp, k)])));
      expect(new Set(many.map((m) => m.n)).size).toBe(4);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
