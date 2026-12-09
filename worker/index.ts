// DeshMap's background worker (deploy/units/deshmap-worker.service: `pnpm worker`). A small loop:
// every minute it asks each job (worker/jobs) whether it is due and runs the ones that are, one at
// a time. A failing job is logged and tried again on a later round; the loop goes on.
//
//   pnpm worker                       run until stopped (SIGTERM / Ctrl-C finish the current job)
//   pnpm worker --once                one round, then exit
//   pnpm worker --once --force alerts run that job now, due or not
//
// Settings: DATABASE_URL, and VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY for alerts (without them the
// alerts job is never due). DESHMAP_WORKER_INTERVAL_SEC changes the minute.

import type { Sql } from 'postgres';
import { sql } from '../src/lib/db/index';
import { JOBS, type Job, type JobContext } from './jobs/index';

const args = process.argv.slice(2);
const once = args.includes('--once');
const forceIndex = args.indexOf('--force');
const forced = forceIndex >= 0 ? (args[forceIndex + 1] ?? '').split(',').filter(Boolean) : [];
const interval = Math.max(5, Number(process.env.DESHMAP_WORKER_INTERVAL_SEC ?? 60)) * 1000;

let stopping = false;
let wake: (() => void) | null = null;

function log(job: string, message: string): void {
  console.log(`${new Date().toISOString()} [${job}] ${message}`);
}

function context(db: Sql): JobContext {
  return {
    sql: db,
    now: new Date(),
    async getState(key) {
      const [row] = await db<{ value: string | null }[]>`select value from app.job_state where job = ${key}`;
      return row?.value ?? null;
    },
    async setState(key, value) {
      await db`insert into app.job_state (job, value, updated_at) values (${key}, ${value}, now())
               on conflict (job) do update set value = excluded.value, updated_at = excluded.updated_at`;
    },
  };
}

async function runJob(job: Job): Promise<void> {
  const ctx = context(sql);
  const force = forced.includes(job.name);
  try {
    if (!force && !(await job.due(ctx))) return;
    const started = Date.now();
    const line = await job.run(ctx);
    log(job.name, `${line} (${Date.now() - started} ms)`);
  } catch (error) {
    // `pub` is swapped by the nightly build; a "relation does not exist" here passes in a minute.
    log(job.name, `failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function round(): Promise<void> {
  for (const job of JOBS) {
    if (stopping) return;
    await runJob(job);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    wake = () => {
      clearTimeout(timer);
      resolve();
    };
  });
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopping = true;
    wake?.();
  });
}

async function main(): Promise<void> {
  const unknown = forced.filter((name) => !JOBS.some((j) => j.name === name));
  if (unknown.length) throw new Error(`no such job: ${unknown.join(', ')} (jobs: ${JOBS.map((j) => j.name).join(', ')})`);
  log('worker', `started: ${JOBS.map((j) => j.name).join(', ')}${once ? ' (once)' : `, every ${interval / 1000} s`}`);
  do {
    await round();
    if (once || stopping) break;
    await sleep(interval);
  } while (!stopping);
  log('worker', 'stopped');
}

main()
  .then(() => sql.end({ timeout: 5 }))
  .catch(async (error) => {
    console.error(error);
    await sql.end({ timeout: 1 });
    process.exit(1);
  });
