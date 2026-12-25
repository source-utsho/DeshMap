// For what has to be read off the clock before the database is asked: a time taken after the answer
// would say that the answer knows what was written while it was on its way.

import type { Sql } from '../lib/db';

/** The same database, with 20 ms more to each answer; and when each question was asked. Transactions stay as they are. */
export function slowed(db: Sql): { db: Sql; asked: number[] } {
  const asked: number[] = [];
  const slow = new Proxy(db, {
    apply(target, self, args: unknown[]) {
      const query: unknown = Reflect.apply(target, self, args);
      if (!Array.isArray((args[0] as { raw?: unknown }).raw)) return query; // not a question but a value for one, as sql(list)
      asked.push(Date.now());
      return (async () => {
        const answer = await query;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return answer;
      })();
    },
  });
  return { db: slow, asked };
}
