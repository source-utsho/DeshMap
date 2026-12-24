// The moderators' console's sign-up counts (SPEC B23; PLAN "C13"). Numbers only: how many accounts
// were made by each way, today in Dhaka and in all, and how many codes each sender sent against its
// way's daily stop. Nothing here reads a way, a mark, a locked detail or a position, so the console
// cannot show one by mistake.
//
// Sender trouble (card C15): when the text sender is Alpha SMS, its balance is asked (2 seconds at
// most, once a minute per process, alongside the counts' queries) and read as "balance low", "not
// authorised" or "balance not known"; and each way's sends today whose outcome was not known are
// counted (code.ts keeps them in app.rate_limit). Nothing of the key reaches the answer or a log.

import 'server-only';
import type { Sql } from '../db';
import { dailyMax, notKnownToday, stoppedWays } from './code';
import { transportOf, type CodeWay, type Env } from './send';
import { alphaBalance } from './send/alphasms';

/** Under this balance in taka the console says "balance low": about 500 texts at 0.40 taka each. The owner may change it. */
export const LOW_BALANCE_TAKA = 200;
/** The console waits this long for the balance, then says "balance not known". */
export const BALANCE_TIMEOUT_MS = 2_000;
/** One balance ask per process per this time, however many moderators open the console. */
export const BALANCE_ASK_EVERY_MS = 60_000;

/** The ways an account can be made, in the order the console lists them (the sheet's, then passkey). */
export const MADE_BY = ['mobile', 'email', 'facebook', 'passkey'] as const;
export type MadeBy = (typeof MADE_BY)[number];

const CODE_WAYS = ['mobile', 'email'] as const satisfies readonly CodeWay[];

/** `screen` shows the code on the page (private preview), `file` keeps it on the server (tests). */
export type TransportKind = 'real' | 'preview' | 'test';

export function transportKind(transport: string): TransportKind {
  if (transport === 'screen') return 'preview';
  if (transport === 'file') return 'test';
  return 'real';
}

export interface SendRow {
  way: CodeWay;
  transport: string;
  kind: TransportKind;
  today: number;
  total: number;
}

export interface WayStop {
  way: CodeWay;
  /** The sender set for the way now; null when none is. */
  transport: string | null;
  /** Codes that sender sent today in Dhaka: what the stop is counted against. */
  sentToday: number;
  max: number;
  stopped: boolean;
}

/**
 * What the console warns of about a sender: the text sender's balance under LOW_BALANCE_TAKA, its
 * key refused, its balance not known (any other failure of the ask: never "the account is broken"),
 * or sends today whose outcome was not known.
 */
export type SenderTrouble = { way: CodeWay; transport: string } & (
  | { reason: 'balance_low'; balance: number; min: number }
  | { reason: 'not_authorised' }
  | { reason: 'balance_not_known' }
  | { reason: 'not_known'; count: number }
);

export interface SignupCounts {
  accounts: Record<MadeBy, { today: number; total: number }>;
  sends: SendRow[];
  stops: WayStop[];
  /** The ways whose sender now is `screen`: codes are shown on screen, not sent. */
  preview: CodeWay[];
  troubles: SenderTrouble[];
}

export interface CountsContext {
  db?: Sql;
  now?: Date;
  env?: Env;
  /** For the text sender's balance ask; default the global fetch. */
  fetch?: typeof fetch;
}

async function appDb(): Promise<Sql> {
  return (await import('../db')).sql;
}

let asked: { at: number; answer: Promise<SenderTrouble | null> } | null = null;

/** The text sender's balance line, or null when there is nothing to say or the sender is not alphasms. */
export function balanceTrouble(env: Env, { fetch = globalThis.fetch, now = Date.now() }: { fetch?: typeof globalThis.fetch; now?: number } = {}): Promise<SenderTrouble | null> {
  if (transportOf('mobile', env) !== 'alphasms') return Promise.resolve(null);
  if (!asked || now < asked.at || now - asked.at >= BALANCE_ASK_EVERY_MS) asked = { at: now, answer: askBalance(env, fetch) };
  return asked.answer;
}

async function askBalance(env: Env, fetch: typeof globalThis.fetch): Promise<SenderTrouble | null> {
  const base = { way: 'mobile', transport: 'alphasms' } as const;
  let reason: string;
  try {
    const b = await alphaBalance({ env, fetch, timeoutMs: BALANCE_TIMEOUT_MS });
    if (b.ok) return b.balance < LOW_BALANCE_TAKA ? { ...base, reason: 'balance_low', balance: b.balance, min: LOW_BALANCE_TAKA } : null;
    if (b.reason === 'not_authorised') return { ...base, reason: 'not_authorised' };
    reason = b.reason;
  } catch {
    reason = 'error';
  }
  // The reason word only: the ask's form held the key, nothing of it is written here.
  console.warn(`[alphasms] balance not known: ${reason}`);
  return { ...base, reason: 'balance_not_known' };
}

/** The balance line (asked before the counts' queries, awaited after) and each way's not-known sends today. */
async function senderTroubles(balance: Promise<SenderTrouble | null>, db: Sql, now: Date, env: Env): Promise<SenderTrouble[]> {
  const troubles: SenderTrouble[] = [];
  for (const way of CODE_WAYS) {
    const transport = transportOf(way, env);
    if (!transport) continue;
    const count = await notKnownToday(way, transport, { db, now });
    if (count > 0) troubles.push({ way, transport, reason: 'not_known', count });
  }
  const b = await balance;
  return b ? [b, ...troubles] : troubles;
}

export async function signupCounts(ctx: CountsContext = {}): Promise<SignupCounts> {
  const env = ctx.env ?? process.env;
  const now = ctx.now ?? new Date();
  const db = ctx.db ?? (await appDb());
  // Asked first so the provider's answer comes while the database is read; it never rejects.
  const balance = balanceTrouble(env, { fetch: ctx.fetch, now: now.getTime() });

  const accountRows = await db<{ made_by: string; today: string; total: string }[]>`
    select made_by,
           count(*) filter (where (created_at at time zone 'Asia/Dhaka')::date = (${now}::timestamptz at time zone 'Asia/Dhaka')::date) as today,
           count(*) as total
    from app.account group by made_by`;
  const accounts = Object.fromEntries(MADE_BY.map((m) => [m, { today: 0, total: 0 }])) as SignupCounts['accounts'];
  for (const r of accountRows) {
    if (r.made_by in accounts) accounts[r.made_by as MadeBy] = { today: Number(r.today), total: Number(r.total) };
  }

  const sendRows = await db<{ way: CodeWay; transport: string; today: string; total: string }[]>`
    select way, transport,
           coalesce(sum(sent) filter (where day = (${now}::timestamptz at time zone 'Asia/Dhaka')::date), 0) as today,
           sum(sent) as total
    from app.send_count group by way, transport order by way desc, transport`;
  const sends = sendRows.map((r) => ({ way: r.way, transport: r.transport, kind: transportKind(r.transport), today: Number(r.today), total: Number(r.total) }));

  // The stop is decided by the code engine's own rule, so the console never disagrees with it.
  const stopped = await stoppedWays({ db, now, env });
  const stops = CODE_WAYS.map((way): WayStop => {
    const transport = transportOf(way, env) ?? null;
    const sentToday = transport ? (sends.find((s) => s.way === way && s.transport === transport)?.today ?? 0) : 0;
    return { way, transport, sentToday, max: dailyMax(way, env), stopped: stopped.includes(way) };
  });

  return { accounts, sends, stops, preview: CODE_WAYS.filter((w) => transportOf(w, env) === 'screen'), troubles: await senderTroubles(balance, db, now, env) };
}

export type SignupNotice =
  | { kind: 'preview'; ways: CodeWay[] }
  | { kind: 'stopped'; way: CodeWay; max: number }
  | ({ kind: 'trouble' } & SenderTrouble);

/** The lines the console puts above the counts, most urgent first: preview sender, stops, troubles. */
export function signupNotices(c: SignupCounts): SignupNotice[] {
  return [
    ...(c.preview.length ? [{ kind: 'preview' as const, ways: c.preview }] : []),
    ...c.stops.filter((s) => s.stopped).map((s) => ({ kind: 'stopped' as const, way: s.way, max: s.max })),
    ...c.troubles.map((t) => ({ kind: 'trouble' as const, ...t })),
  ];
}
