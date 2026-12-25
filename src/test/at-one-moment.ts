// Lets requests meet at one moment, for tests of what a lock is there for: two clicks that arrive
// together, a comment while its post is being deleted.

import { expect, vi } from 'vitest';
import type { Sql } from '../lib/db';

/**
 * `hold` takes a lock the requests need, on a client of its own (`other`); each request is started and
 * waits (for the lock, or for one that waits) before the next starts; then the lock is let go. What
 * `hold` wrote is undone, unless it is to be saved.
 */
export async function atOneMoment<T>(other: Sql, hold: (tx: Sql) => Promise<unknown>, starts: (() => Promise<T>)[], end: 'undone' | 'saved' = 'undone'): Promise<T[]> {
  const running: Promise<T>[] = [];
  const letGo = new Error('let go');
  await other
    .begin(async (raw) => {
      const [{ holder }] = await raw<{ holder: number }[]>`select pg_backend_pid() as holder`;
      await hold(raw as unknown as Sql);
      for (const start of starts) {
        running.push(start());
        await vi.waitFor(async () => {
          const [{ n }] = await other<{ n: number }[]>`
            with recursive held (pid) as (
              select ${holder}::int union select a.pid from pg_stat_activity a join held h on h.pid = any(pg_blocking_pids(a.pid)))
            select count(*)::int - 1 as n from held`;
          expect(n, 'requests that wait').toBe(running.length);
        }, 10_000);
      }
      if (end === 'undone') throw letGo;
    })
    .catch((error: unknown) => {
      if (error !== letGo) throw error;
    });
  return Promise.all(running);
}
