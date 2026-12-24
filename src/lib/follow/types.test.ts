import { describe, expect, it } from 'vitest';
import { followOpSchema, updatesItemSchema } from './schemas';
import { FOLLOW_KINDS, followKey, isFollowKind, normaliseFollowId, parseFollowKey } from './types';

describe('follow kinds and ids', () => {
  it('an office can be followed (network step 1, A19)', () => {
    expect(FOLLOW_KINDS).toContain('office');
    expect(isFollowKind('office')).toBe(true);
    expect(isFollowKind('person')).toBe(false);
  });

  it('an office id is a numeric key, as on the office page', () => {
    expect(normaliseFollowId('office', '210813006968038')).toBe('210813006968038');
    expect(normaliseFollowId('office', ' 42 ')).toBe('42');
    expect(normaliseFollowId('office', '৪২')).toBe('42');
    expect(normaliseFollowId('office', '0')).toBeNull();
    expect(normaliseFollowId('office', '042')).toBeNull();
    expect(normaliseFollowId('office', 'U-166')).toBeNull();
    expect(normaliseFollowId('office', '99999999999999999')).toBeNull();
    expect(normaliseFollowId('office', 42)).toBeNull();
  });

  it('the other kinds keep their ids', () => {
    expect(normaliseFollowId('place', 'U-166')).toBe('U-166');
    expect(normaliseFollowId('firm', '1040383')).toBe('1040383');
    expect(normaliseFollowId('firm', 'U-166')).toBeNull();
  });

  it('an office follow has a key that reads back', () => {
    expect(followKey('office', '42')).toBe('office:42');
    expect(parseFollowKey('office:42')).toEqual({ kind: 'office', id: '42' });
    expect(parseFollowKey('office:U-166')).toBeNull();
  });

  it('the shared request schemas accept an office and refuse a bad office id', () => {
    const op = followOpSchema.safeParse({ op: 'add', kind: 'office', id: '42', at: '2026-12-24T00:00:00Z' });
    expect(op.success && op.data).toMatchObject({ kind: 'office', id: '42' });
    expect(followOpSchema.safeParse({ op: 'add', kind: 'office', id: 'DROP TABLE', at: '2026-12-24T00:00:00Z' }).success).toBe(false);
    const item = updatesItemSchema.safeParse({ kind: 'office', id: '42', since: '2026-12-01T00:00:00Z', seen: ['tender:1'] });
    expect(item.success && item.data).toMatchObject({ kind: 'office', id: '42', seen: ['tender:1'] });
  });
});
