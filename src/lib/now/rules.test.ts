import { describe, expect, it } from 'vitest';
import {
  addDays,
  dueDate,
  eventCount,
  eventsOf,
  foldGroups,
  isThin,
  mergeDays,
  NOW_PAGE,
  nowWindow,
  widerReach,
  type EventGroup,
  type WorkDates,
} from './rules';

const TODAY = '2026-12-24';

const work = (over: Partial<WorkDates> = {}): WorkDates => ({
  stage: 'under_way',
  publishedAt: null,
  signedAt: null,
  plannedCompletion: null,
  statusEnd: null,
  overdue: false,
  ...over,
});

const group = (n: number, over: Partial<EventGroup> = {}): EventGroup => ({
  date: '2026-12-20',
  event: 'tender',
  officeId: '7',
  n,
  workIds: Array.from({ length: Math.min(n, 3) }, (_, i) => String(1000 - i)),
  ...over,
});

describe('addDays', () => {
  it('counts calendar days across months and years', () => {
    expect(addDays('2026-12-24', -29)).toBe('2026-11-25');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('window and 50', () => {
  it('starts with the last 30 days, today included', () => {
    expect(nowWindow(TODAY, false)).toEqual({ from: '2026-11-25', to: TODAY });
  });

  it('"Older" continues from the day before the 30 days back to 180 days, without repeating them', () => {
    const recent = nowWindow(TODAY, false);
    const older = nowWindow(TODAY, true);
    expect(older).toEqual({ from: addDays(TODAY, -179), to: addDays(TODAY, -30) });
    expect(addDays(older.to, 1)).toBe(recent.from);
  });

  it('never gives more than 50 items, and never splits a group', () => {
    const groups = Array.from({ length: 60 }, (_, i) => group(1, { officeId: String(i + 1), workIds: [String(i + 1)] }));
    const out = foldGroups(groups);
    expect(out.items).toHaveLength(50);
    expect(out.used).toBe(50);

    // 16 groups of 3 = 48 items; a 17th group of 3 would make 51, so it waits for the next page.
    const threes = Array.from({ length: 20 }, (_, i) => group(3, { officeId: String(i + 1) }));
    const t = foldGroups(threes);
    expect(t.items).toHaveLength(48);
    expect(t.used).toBe(16);
  });
});

describe('three events', () => {
  it('a tender is dated by the Dhaka day it was published', () => {
    // 20:30 UTC on the 22nd is 02:30 on the 23rd in Dhaka.
    expect(eventsOf(work({ stage: 'tender_open', publishedAt: '2026-12-22T20:30:00Z' }), TODAY)).toEqual([{ event: 'tender', date: '2026-12-23' }]);
    expect(eventsOf(work({ stage: 'tender_open', publishedAt: '2026-12-22T17:59:59Z' }), TODAY)).toEqual([{ event: 'tender', date: '2026-12-22' }]);
  });

  it('a contract is dated by its signing', () => {
    expect(eventsOf(work({ signedAt: '2026-12-01' }), TODAY)).toEqual([{ event: 'signed', date: '2026-12-01' }]);
  });

  it('the end date passed only when DeshMap counts the work as overdue', () => {
    const late = { plannedCompletion: '2026-12-10', statusEnd: null };
    expect(eventsOf(work({ ...late, overdue: true }), TODAY)).toEqual([{ event: 'due', date: '2026-12-10' }]);
    // Past its end date but not counted overdue (the source never publishes completion): no event.
    expect(eventsOf(work({ ...late, overdue: false }), TODAY)).toEqual([]);
    expect(eventsOf(work({ ...late, overdue: null }), TODAY)).toEqual([]);
  });

  it('the due date is the later of the planned completion and the status end', () => {
    expect(dueDate(work({ plannedCompletion: '2026-11-01', statusEnd: '2026-12-05' }))).toBe('2026-12-05');
    expect(dueDate(work({ plannedCompletion: '2026-12-05', statusEnd: '2026-11-01' }))).toBe('2026-12-05');
    expect(dueDate(work({ plannedCompletion: null, statusEnd: '2026-11-01' }))).toBe('2026-11-01');
    expect(dueDate(work())).toBeNull();
  });

  it('a work can carry all three, in the order tender, signed, due', () => {
    const all = work({ publishedAt: '2026-06-01T04:00:00Z', signedAt: '2026-07-01', plannedCompletion: '2026-12-01', overdue: true });
    expect(eventsOf(all, TODAY).map((e) => e.event)).toEqual(['tender', 'signed', 'due']);
  });
});

describe('future and cancelled', () => {
  it('drops every event dated after today', () => {
    expect(eventsOf(work({ publishedAt: '2026-12-25T06:00:00Z', signedAt: '2026-12-25' }), TODAY)).toEqual([]);
    // 18:30 UTC on the 24th is already the 25th in Dhaka.
    expect(eventsOf(work({ publishedAt: '2026-12-24T18:30:00Z' }), TODAY)).toEqual([]);
    expect(eventsOf(work({ publishedAt: '2026-12-24T06:00:00Z', signedAt: TODAY }), TODAY)).toHaveLength(2);
  });

  it('an end date that is today has not passed yet', () => {
    expect(eventsOf(work({ plannedCompletion: TODAY, overdue: true }), TODAY)).toEqual([]);
    expect(eventsOf(work({ plannedCompletion: '2026-12-23', overdue: true }), TODAY)).toEqual([{ event: 'due', date: '2026-12-23' }]);
  });

  it('a cancelled work is not announced as a new tender (its contract, if any, still is)', () => {
    expect(eventsOf(work({ stage: 'cancelled', publishedAt: '2026-12-20T06:00:00Z' }), TODAY)).toEqual([]);
    expect(eventsOf(work({ stage: 'cancelled', publishedAt: '2026-12-20T06:00:00Z', signedAt: '2026-12-21' }), TODAY)).toEqual([{ event: 'signed', date: '2026-12-21' }]);
  });
});

describe('fold above 3', () => {
  it('3 events of one kind from one office on one day stay 3 items', () => {
    const out = foldGroups([group(3)]);
    expect(out.items.map((i) => i.kind)).toEqual(['event', 'event', 'event']);
    expect(out.items.map((i) => (i.kind === 'event' ? i.workId : null))).toEqual(['1000', '999', '998']);
  });

  it('4 become one fold item that says how many', () => {
    const out = foldGroups([group(4)]);
    expect(out.items).toHaveLength(1);
    expect(out.items[0]).toMatchObject({ kind: 'fold', group: { n: 4, officeId: '7' } });
  });

  it('events with no office are never folded together', () => {
    const out = foldGroups([group(1, { officeId: null, workIds: ['5'] }), group(1, { officeId: null, workIds: ['4'] })]);
    expect(out.items.map((i) => i.kind)).toEqual(['event', 'event']);
    // A group with no office is one work's own event; even a malformed n > 3 is not folded.
    expect(foldGroups([group(5, { officeId: null })]).items.every((i) => i.kind === 'event')).toBe(true);
  });

  it('counts the events behind the items: a fold counts as its n', () => {
    const out = foldGroups([group(4), group(2, { officeId: '8' })]);
    expect(eventCount(out.items)).toBe(6);
  });
});

describe('thin and wider', () => {
  it('fewer than 5 events in 30 days is thin', () => {
    expect(isThin(0)).toBe(true);
    expect(isThin(4)).toBe(true);
    expect(isThin(5)).toBe(false);
  });

  it('the next wider reach: union, upazila, district, country', () => {
    expect(widerReach('union')).toBe('upazila');
    expect(widerReach('upazila')).toBe('district');
    expect(widerReach('district')).toBe('country');
    expect(widerReach('country')).toBeNull();
  });
});

describe('posts and events in one list', () => {
  /** The posts of a day, newest first. */
  const posts = (date: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${date} post ${i + 1}`, date }));
  const event = (date: string, n = 1, over: Partial<EventGroup> = {}) => group(n, { date, ...over });
  const names = (merged: ReturnType<typeof mergeDays<{ id: string; date: string }>>) =>
    merged.items.map((i) => (i.kind === 'post' ? i.post.id : `${i.group.date} ${i.kind} ${i.group.event}`));

  it('newest day first; in a day its posts, newest first, then its events in their order', () => {
    const groups = [event('2026-12-22'), event('2026-12-22', 1, { event: 'signed' }), event('2026-12-21', 9), event('2026-12-19')];
    const merged = mergeDays(groups, [...posts('2026-12-22', 2), ...posts('2026-12-20', 1), ...posts('2026-12-19', 1)]);
    expect(names(merged)).toEqual([
      '2026-12-22 post 1',
      '2026-12-22 post 2',
      '2026-12-22 event tender',
      '2026-12-22 event signed',
      '2026-12-21 fold tender',
      '2026-12-20 post 1',
      '2026-12-19 post 1',
      '2026-12-19 event tender',
    ]);
    expect(merged.used).toEqual({ groups: 4, posts: 4 });
  });

  it('a day of 60 posts fills the page: the other ten and that day’s events wait', () => {
    const groups = [event('2026-12-22'), event('2026-12-21')];
    const day = posts('2026-12-21', 60);
    const first = mergeDays(groups, day);
    expect(names(first)).toEqual(['2026-12-22 event tender', ...day.slice(0, 49).map((p) => p.id)]);
    expect(first.used).toEqual({ groups: 1, posts: 49 });
    const second = mergeDays(groups.slice(1), day.slice(49));
    expect(names(second)).toEqual([...day.slice(49).map((p) => p.id), '2026-12-21 event tender']);
  });

  it('a page that takes nothing of one of the two says so', () => {
    expect(mergeDays([event('2026-12-20')], posts('2026-12-21', 50)).used).toEqual({ groups: 0, posts: 50 });
    expect(mergeDays(Array(50).fill(event('2026-12-21')), posts('2026-12-20', 1)).used).toEqual({ groups: 50, posts: 0 });
  });

  it('a group of three that does not fit ends the page: it is not split, and nothing below it goes first', () => {
    const groups = [event('2026-12-22', 3), event('2026-12-21')];
    const merged = mergeDays(groups, [...posts('2026-12-22', 48), ...posts('2026-12-21', 1)]);
    expect(merged.items).toHaveLength(48);
    expect(merged.used).toEqual({ groups: 0, posts: 48 });
    expect(mergeDays(groups, posts('2026-12-22', 47)).items, 'one post less and it fits').toHaveLength(NOW_PAGE);
  });

  it('one of the two used up, the other goes on; without posts it is the list of events', () => {
    expect(mergeDays([], posts('2026-12-22', 3)).used).toEqual({ groups: 0, posts: 3 });
    expect(mergeDays<{ date: string }>([], [])).toEqual({ items: [], used: { groups: 0, posts: 0 } });
    const groups = [...Array(48).fill(event('2026-12-22')), event('2026-12-21', 3), event('2026-12-21')];
    const alone = foldGroups(groups);
    expect(alone.used).toBe(48);
    expect(mergeDays(groups, [])).toEqual({ items: alone.items, used: { groups: 48, posts: 0 } });
  });

  it('never more than 50 items, however many there are of each', () => {
    const merged = mergeDays(Array(51).fill(event('2026-12-22')), [...posts('2026-12-22', 30), ...posts('2026-12-21', 21)]);
    expect(merged.items).toHaveLength(NOW_PAGE);
    expect(merged.used).toEqual({ groups: 20, posts: 30 });
  });
});
