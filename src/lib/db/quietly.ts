// For a write that holds a person's words, their account or where they were. When Postgres refuses a
// row it tells the whole of it ("Failing row contains (…)"), in the error the app gets, which the
// server then logs, and in its own log. Written through here, a refused row leaves in neither more
// than the rule that refused it.

import 'server-only';
import postgres from 'postgres';
import { sql as defaultSql, type Sql } from '.';

/** Its message can hold a value too ("invalid input syntax … "), so only the names are kept. */
function named(error: unknown): unknown {
  if (!(error instanceof postgres.PostgresError)) return error;
  const { code, table_name: table, constraint_name: rule } = error;
  return Object.assign(new Error(`refused by the database: ${[code, table, rule].filter(Boolean).join(' ')}`), { code });
}

/** One transaction, as `db.begin`. An error of the work's own comes out as it is. */
export async function quietly<T>(work: (tx: Sql) => Promise<T>, db: Sql = defaultSql): Promise<T> {
  try {
    return (await db.begin(async (raw) => {
      const tx = raw as unknown as Sql;
      await tx`set local log_error_verbosity = 'terse'`;
      return work(tx);
    })) as T;
  } catch (error) {
    throw named(error);
  }
}
