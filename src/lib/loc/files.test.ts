import { describe, expect, it } from 'vitest';
import { auditFileName, parseFileName, queueFileName } from './files';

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
