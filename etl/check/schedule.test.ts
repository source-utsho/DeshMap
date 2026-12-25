import { describe, expect, it } from 'vitest';
import { joinInOrder, runLimited, serialQueue, slowest } from './schedule';

const tick = (ms = 1) => new Promise((r) => setTimeout(r, ms));

describe('serialQueue', () => {
  it('never runs two functions at once, even when they are queued from tasks running side by side', async () => {
    const queue = serialQueue();
    let running = 0;
    let most = 0;
    const order: number[] = [];
    const call = (n: number, ms: number) =>
      queue(async () => {
        running++;
        most = Math.max(most, running);
        await tick(ms);
        order.push(n);
        running--;
        return n;
      });
    const got = await Promise.all([call(1, 5), call(2, 1), call(3, 3), call(4, 0)]);
    expect(most).toBe(1);
    expect(order).toEqual([1, 2, 3, 4]);
    expect(got).toEqual([1, 2, 3, 4]);
  });

  it('a failing call rejects only its own caller; the queue goes on', async () => {
    const queue = serialQueue();
    const bad = queue(async () => {
      throw new Error('warehouse down');
    });
    const good = queue(async () => 'after');
    await expect(bad).rejects.toThrow('warehouse down');
    await expect(good).resolves.toBe('after');
  });
});

describe('runLimited', () => {
  it('runs at most `limit` tasks at once and gives results in the tasks\' order', async () => {
    let running = 0;
    let most = 0;
    const task = (n: number, ms: number) => async () => {
      running++;
      most = Math.max(most, running);
      await tick(ms);
      running--;
      return n;
    };
    const got = await runLimited([task(0, 6), task(1, 1), task(2, 4), task(3, 1), task(4, 2)], 2);
    expect(got).toEqual([0, 1, 2, 3, 4]);
    expect(most).toBe(2);
  });

  it('starts tasks in the order asked, keeps results in task order', async () => {
    const started: number[] = [];
    const task = (n: number) => async () => {
      started.push(n);
      await tick();
      return n * 10;
    };
    const got = await runLimited([task(0), task(1), task(2)], 1, [2, 0, 1]);
    expect(started).toEqual([2, 0, 1]);
    expect(got).toEqual([0, 10, 20]);
  });

  it('a limit of 1 is a one-at-a-time run', async () => {
    let running = 0;
    let most = 0;
    const task = async () => {
      running++;
      most = Math.max(most, running);
      await tick();
      running--;
    };
    await runLimited([task, task, task], 1);
    expect(most).toBe(1);
  });

  it('refuses a bad limit or a start order that misses or repeats a task', async () => {
    await expect(runLimited([async () => 1], 0)).rejects.toThrow('limit');
    await expect(runLimited([async () => 1, async () => 2], 2, [0, 0])).rejects.toThrow('startOrder');
    await expect(runLimited([async () => 1, async () => 2], 2, [0])).rejects.toThrow('startOrder');
    await expect(runLimited([async () => 1], 2, [1])).rejects.toThrow('startOrder');
  });
});

describe('joinInOrder', () => {
  it('prints the units in listed order', () => {
    expect(
      joinInOrder([
        { step: 'counts', checks: ['a', 'b'], failed: false },
        { step: 'stages', checks: ['c'], failed: false },
        { step: 'stages', checks: ['d', 'e'], failed: false },
      ]),
    ).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('a step that fails part-way keeps what it added and its error row, and drops its later parts', () => {
    expect(
      joinInOrder([
        { step: 'counts', checks: ['a'], failed: false },
        { step: 'place', checks: ['b'], failed: false },
        { step: 'place', checks: ['c', 'place: error timeout'], failed: true },
        { step: 'place', checks: ['d'], failed: false },
        { step: 'place', checks: ['e', 'place: error later'], failed: true },
        { step: 'linking', checks: ['f'], failed: false },
      ]),
    ).toEqual(['a', 'b', 'c', 'place: error timeout', 'f']);
  });

  it('an error in one step does not stop the next step', () => {
    expect(
      joinInOrder([
        { step: 'one', checks: ['one: error x'], failed: true },
        { step: 'two', checks: ['b'], failed: false },
      ]),
    ).toEqual(['one: error x', 'b']);
  });
});

describe('slowest', () => {
  it('slowest first, ties keep their printed order, at most n', () => {
    const c = [
      { name: 'a', seconds: 1 },
      { name: 'b', seconds: 9 },
      { name: 'c', seconds: 3 },
      { name: 'd', seconds: 9 },
    ];
    expect(slowest(c, 3).map((x) => x.name)).toEqual(['b', 'd', 'c']);
    expect(slowest(c, 10)).toHaveLength(4);
  });
});
