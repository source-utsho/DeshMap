import { describe, expect, it } from 'vitest';
import { followOpsSchema } from './schemas';
import { addFollow, EMPTY_STATE, isFollowing, parseState, reconcile, removeFollow, startSync, stopSync, type DeviceState } from './state';
import { followKey, MAX_FOLLOWS, normaliseFollowId, parseFollowKey } from './types';

const T0 = new Date('2026-12-09T04:00:00Z');
const T1 = new Date('2026-12-09T05:00:00Z');

describe('follow ids', () => {
  it('accepts each kind’s own ids, in their canonical form, and nothing else', () => {
    expect(normaliseFollowId('place', 'U-166')).toBe('U-166');
    expect(normaliseFollowId('place', 'CC-dhaka_north')).toBe('CC-dhaka_north');
    expect(normaliseFollowId('place', 'BD')).toBe('BD');
    expect(normaliseFollowId('place', 'gazipur-kapasia')).toBeNull(); // a slug is not an id
    expect(normaliseFollowId('work', 't-1048576')).toBe('T-1048576');
    expect(normaliseFollowId('work', 'L-781AD81473A5')).toBe('L-781ad81473a5');
    expect(normaliseFollowId('work', 'U-166')).toBeNull();
    expect(normaliseFollowId('firm', '১০৪০৩৮৩')).toBe('1040383');
    expect(normaliseFollowId('firm', '12x')).toBeNull();
    expect(normaliseFollowId('firm', 'x'.repeat(65))).toBeNull();
    expect(normaliseFollowId('place', 42 as unknown as string)).toBeNull();
  });

  it('keys round-trip', () => {
    expect(parseFollowKey(followKey('work', 'T-5'))).toEqual({ kind: 'work', id: 'T-5' });
    expect(parseFollowKey('office:1')).toEqual({ kind: 'office', id: '1' });
    expect(parseFollowKey('union:1')).toBeNull();
    expect(parseFollowKey('nonsense')).toBeNull();
  });
});

describe('the device list', () => {
  it('adds newest first, once, and says why it did not', () => {
    const first = addFollow(EMPTY_STATE, 'place', 'U-166', T0);
    expect(first.outcome).toBe('added');
    let state = first.state;
    ({ state } = addFollow(state, 'work', 't-9', T1));
    expect(state.items.map((i) => `${i.kind}:${i.id}`)).toEqual(['work:T-9', 'place:U-166']);
    expect(state.items[1].since).toBe(T0.toISOString());
    expect(addFollow(state, 'work', 'T-9', T1).outcome).toBe('exists');
    expect(addFollow(state, 'firm', 'not-a-firm', T1).outcome).toBe('invalid');
    expect(isFollowing(state, 'work', 'T-9')).toBe(true);
    // Not syncing: nothing is queued for the server.
    expect(state.pending).toEqual([]);
  });

  it('stops at the cap', () => {
    let state: DeviceState = EMPTY_STATE;
    for (let i = 1; i <= MAX_FOLLOWS; i++) state = addFollow(state, 'firm', String(i), T0).state;
    expect(state.items).toHaveLength(MAX_FOLLOWS);
    expect(addFollow(state, 'firm', '999999', T0).outcome).toBe('full');
  });

  it('removes an item and what it remembered of it', () => {
    let { state } = addFollow(EMPTY_STATE, 'place', 'U-166', T0);
    state = { ...state, seen: { 'place:U-166': { at: T0.toISOString(), ids: ['T-1'] } } };
    state = removeFollow(state, 'place', 'U-166', T1);
    expect(state.items).toEqual([]);
    expect(state.seen).toEqual({});
    expect(removeFollow(state, 'place', 'U-166', T1)).toBe(state);
  });

  it('queues changes for the server only while syncing, the last change to an item winning', () => {
    let state = addFollow(EMPTY_STATE, 'place', 'U-166', T0).state;
    state = addFollow(state, 'firm', '7', T0).state;
    state = startSync(state, T1);
    // Every item once, oldest first.
    expect(state.pending.map((p) => `${p.op}:${p.id}`)).toEqual(['add:U-166', 'add:7']);
    state = removeFollow(state, 'firm', '7', T1);
    expect(state.pending.map((p) => `${p.op}:${p.id}`)).toEqual(['add:U-166', 'remove:7']);
    state = addFollow(state, 'firm', '7', T1).state;
    expect(state.pending.map((p) => `${p.op}:${p.id}`)).toEqual(['add:U-166', 'add:7']);
    expect(stopSync(state)).toMatchObject({ sync: false, pending: [] });
  });

  it('marks the list re-sent at the start of syncing as a re-send, never as a tap (C15 item 39)', () => {
    let state = addFollow(EMPTY_STATE, 'place', 'U-166', T0).state;
    state = addFollow(state, 'firm', '7', T0).state;
    state = startSync(state, T1);
    expect(state.pending.map((p) => p.resend)).toEqual([true, true]);
    // A tap on one of them afterwards is the member's own: it replaces the re-send, unmarked.
    state = addFollow(removeFollow(state, 'firm', '7', T1), 'firm', '7', T1).state;
    expect(state.pending.find((p) => p.id === '7')).not.toHaveProperty('resend');
    expect(state.pending.find((p) => p.id === 'U-166')).toMatchObject({ resend: true });
    // Kept across a reload, and sent to the server as it is.
    const back = parseState(JSON.stringify(state));
    expect(back.pending).toEqual(state.pending);
    const sent = followOpsSchema.parse({ ops: back.pending });
    expect(sent.ops.map((o) => o.resend)).toEqual([true, undefined]);
  });

  it('reads only `resend: true` from storage or a request', () => {
    const stored = { v: 1, items: [{ kind: 'place', id: 'U-166', since: T0.toISOString() }], seen: {}, sync: true, lastVisit: null, pending: [
      { op: 'add', kind: 'place', id: 'U-166', at: T0.toISOString(), resend: 'yes' },
      { op: 'add', kind: 'place', id: 'U-1', at: T0.toISOString(), resend: true },
    ] };
    expect(parseState(JSON.stringify(stored)).pending.map((p) => p.resend)).toEqual([undefined, true]);
    expect(followOpsSchema.safeParse({ ops: [{ op: 'add', kind: 'place', id: 'U-1', at: T0.toISOString(), resend: false }] }).success).toBe(false);
  });

  it('takes the server’s list, then re-applies what changed on the device while the request was out', () => {
    let state = startSync(addFollow(EMPTY_STATE, 'place', 'U-166', T0).state, T0);
    state = { ...state, seen: { 'place:U-166': { at: T0.toISOString() }, 'place:U-1': { at: T0.toISOString() } } };
    // Sent: add U-166. Meanwhile the person follows T-9.
    state = addFollow(state, 'work', 'T-9', T1).state;
    const server = [
      { kind: 'place' as const, id: 'U-166', since: T1.toISOString() },
      { kind: 'firm' as const, id: '7', since: T0.toISOString() }, // followed on another device of the account
    ];
    const next = reconcile(state, server, 1, T1);
    expect(next.items.map((i) => `${i.kind}:${i.id}`)).toEqual(['work:T-9', 'place:U-166', 'firm:7']);
    // The device's own "since" is kept for what it followed itself.
    expect(next.items.find((i) => i.id === 'U-166')!.since).toBe(T0.toISOString());
    expect(next.pending.map((p) => `${p.op}:${p.id}`)).toEqual(['add:T-9']);
    expect(Object.keys(next.seen)).toEqual(['place:U-166']);
  });
});

describe('reading storage', () => {
  it('keeps what is well formed and drops the rest', () => {
    const raw = JSON.stringify({
      v: 1,
      items: [
        { kind: 'place', id: 'U-166', since: '2026-12-01T00:00:00Z' },
        { kind: 'place', id: 'U-166', since: '2026-12-01T00:00:00Z' },
        { kind: 'union', id: '5', since: '2026-12-01T00:00:00Z' },
        { kind: 'work', id: 't-12', since: 'yesterday' },
        null,
      ],
      seen: { 'place:U-166': { at: '2026-12-02T00:00:00Z' }, 'firm:1': { at: 'x' }, 'work:T-12': 'bad' },
      sync: true,
      pending: [{ op: 'add', kind: 'place', id: 'U-166', at: '2026-12-01T00:00:00Z' }, { op: 'drop', kind: 'place', id: 'U-1', at: 'x' }],
      lastVisit: '2026-12-02T00:00:00Z',
    });
    const state = parseState(raw);
    expect(state.items).toEqual([
      { kind: 'place', id: 'U-166', since: '2026-12-01T00:00:00Z' },
      { kind: 'work', id: 'T-12', since: new Date(0).toISOString() },
    ]);
    expect(Object.keys(state.seen)).toEqual(['place:U-166']);
    expect(state.pending).toHaveLength(1);
    expect(state.sync).toBe(true);
    expect(state.lastVisit).toBe('2026-12-02T00:00:00Z');
  });

  it('starts empty from nothing, from junk and from another version', () => {
    expect(parseState(null)).toBe(EMPTY_STATE);
    expect(parseState('{not json')).toBe(EMPTY_STATE);
    expect(parseState(JSON.stringify({ v: 2, items: [] }))).toBe(EMPTY_STATE);
    expect(parseState('[]')).toBe(EMPTY_STATE);
  });
});
