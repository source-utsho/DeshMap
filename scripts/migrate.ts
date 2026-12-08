// Applies db/migrations/*.sql in name order, once each, and records them in app.schema_migration.
// Usage: pnpm db:migrate   (reads DATABASE_URL)

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sql } from '../src/lib/db/index.ts';

const dir = join(process.cwd(), 'db', 'migrations');

async function main(): Promise<void> {
  await sql`create schema if not exists app`;
  await sql`create table if not exists app.schema_migration (
    name text primary key,
    applied_at timestamptz not null default now()
  )`;

  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const done = new Set((await sql<{ name: string }[]>`select name from app.schema_migration`).map((r) => r.name));

  let applied = 0;
  for (const file of files) {
    if (done.has(file)) continue;
    const text = await readFile(join(dir, file), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(text);
      await tx`insert into app.schema_migration (name) values (${file})`;
    });
    console.log(`applied ${file}`);
    applied++;
  }
  console.log(applied ? `${applied} migration(s) applied` : 'database is up to date');
}

main()
  .then(() => sql.end())
  .catch(async (err) => {
    console.error(err);
    await sql.end({ timeout: 1 });
    process.exit(1);
  });
