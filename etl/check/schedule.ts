// How etl/check/reconcile.ts runs its checks side by side without changing what it prints.
//
// The checks are split into units (a step, or a part of a step). Units run a few at a time on
// DeshMap's database; the warehouse is only ever asked one query at a time (docs/DATA.md), so every
// warehouse call goes through one serial queue whichever unit makes it. The table is then printed
// in the order a one-at-a-time run would have printed it, whatever order the units finished in.

/** A queue that runs the functions given to it one after another, never two at once. A function
 *  that fails does not stop the ones queued behind it. */
export function serialQueue(): <T>(fn: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn);
    tail = run.catch(() => undefined);
    return run;
  };
}

/** Runs the tasks at most `limit` at a time, starting them in `startOrder` (indexes into `tasks`;
 *  default: as listed), and gives the results back in the tasks' own order. */
export async function runLimited<T>(tasks: (() => Promise<T>)[], limit: number, startOrder?: number[]): Promise<T[]> {
  if (!Number.isInteger(limit) || limit < 1) throw new Error(`limit must be a whole number of at least 1, not ${limit}`);
  const order = startOrder ?? tasks.map((_, i) => i);
  if (order.length !== tasks.length || new Set(order).size !== tasks.length || order.some((i) => !(i in tasks))) {
    throw new Error('startOrder must name every task once');
  }
  const results: T[] = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < order.length) {
      const i = order[next++] as number;
      results[i] = await (tasks[i] as () => Promise<T>)();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

/** What one unit gave: its checks in the order it added them. A unit that failed has its error row
 *  as its last check, as a one-at-a-time run added it. */
export type UnitResult<C> = { step: string; checks: C[]; failed: boolean };

/** The checks as a one-at-a-time run prints them. Units are listed in that run's order, and the
 *  parts of one step are next to each other. A step that failed part-way printed the checks it had
 *  added and then one error row, and nothing from the step after that point: so the units of that
 *  step after the failing one are dropped. */
export function joinInOrder<C>(units: UnitResult<C>[]): C[] {
  const out: C[] = [];
  let stopped: string | null = null;
  units.forEach((u, i) => {
    if (i > 0 && units[i - 1]?.step !== u.step) stopped = null;
    if (stopped === u.step) return;
    out.push(...u.checks);
    if (u.failed) stopped = u.step;
  });
  return out;
}

/** The `n` slowest checks, slowest first; checks that took as long keep their printed order. */
export function slowest<C extends { seconds: number }>(checks: C[], n: number): C[] {
  return checks
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.seconds - a.c.seconds || a.i - b.i)
    .slice(0, n)
    .map((x) => x.c);
}
