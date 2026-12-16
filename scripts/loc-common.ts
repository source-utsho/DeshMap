// Shared by the scripts of the agent-session path (docs/LOCATE.md, method 7): which database and
// which candidates' table to use. --test-db runs on deshmap_test (the pilot and dry runs: candidates
// in a fixture table there, answers into its app.loc_answer); without it, the live database.

import postgres from 'postgres';
import { testDatabaseUrl } from '../src/test/db.ts';
import { DEFAULT_CANDIDATES, checkTableName } from '../src/lib/loc/store.ts';
import type { Sql } from '../src/lib/db/index.ts';

export const COMMON_OPTIONS = {
  'test-db': { type: 'boolean', default: false },
  candidates: { type: 'string', default: DEFAULT_CANDIDATES },
  dir: { type: 'string', default: 'loc' },
} as const;

export async function openDb(testDb: boolean): Promise<Sql> {
  if (testDb) return postgres(testDatabaseUrl(), { max: 2, onnotice: () => {} }) as unknown as Sql;
  return (await import('../src/lib/db/index.ts')).sql;
}

export async function candidatesTable(db: Sql, name: string): Promise<string> {
  const t = checkTableName(name);
  const [r] = await db<{ ok: boolean }[]>`select to_regclass(${t}) is not null as ok`;
  if (!r.ok) {
    throw new Error(`${t} does not exist${t === DEFAULT_CANDIDATES ? ': step 36 has not written candidates yet (L2/L3); for a dry run use --test-db --candidates loc_pilot.loc_candidate' : ''}`);
  }
  return t;
}

export function run(main: (db: { current?: Sql }) => Promise<void>): void {
  const holder: { current?: Sql } = {};
  main(holder)
    .then(() => holder.current?.end())
    .catch(async (err) => {
      console.error(err instanceof Error ? err.message : err);
      await holder.current?.end({ timeout: 1 });
      process.exit(1);
    });
}
