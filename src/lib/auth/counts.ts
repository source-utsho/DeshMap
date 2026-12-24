// The moderators' console's sign-up counts (SPEC B23; PLAN "C13"). Numbers only: how many accounts
// were made by each way, today in Dhaka and in all, and how many codes each sender sent against its
// way's daily stop. Nothing here reads a way, a mark, a locked detail or a position, so the console
// cannot show one by mistake.
//
// Seam (`troubles`): a sender's own reason for failing — Alpha SMS's `low_balance` (out of money) or
// `not_authorised` — is today only on its result and in one journal line (handoff 81, decision 2);
// app.send_count keeps counts only. Until a later card stores those reasons by day, `troubles` is
// empty and the console shows no such line. Fill `senderTroubles` and the console shows them.

import 'server-only';
import type { Sql } from '../db';
import { dailyMax, stoppedWays } from './code';
import { transportOf, type CodeWay, type Env } from './send';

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

export interface SenderTrouble {
  way: CodeWay;
  transport: string;
  /** The sender's own word, e.g. Alpha SMS's `low_balance` or `not_authorised`. */
  reason: string;
  count: number;
}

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
}

async function appDb(): Promise<Sql> {
  return (await import('../db')).sql;
}

/** What a sender reported today. Empty until reasons are stored (see the seam above). */
async function senderTroubles(): Promise<SenderTrouble[]> {
  return [];
}

export async function signupCounts(ctx: CountsContext = {}): Promise<SignupCounts> {
  const env = ctx.env ?? process.env;
  const now = ctx.now ?? new Date();
  const db = ctx.db ?? (await appDb());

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

  return { accounts, sends, stops, preview: CODE_WAYS.filter((w) => transportOf(w, env) === 'screen'), troubles: await senderTroubles() };
}

export type SignupNotice =
  | { kind: 'preview'; ways: CodeWay[] }
  | { kind: 'stopped'; way: CodeWay; max: number }
  | { kind: 'trouble'; way: CodeWay; reason: string; count: number };

/** The lines the console puts above the counts, most urgent first: preview sender, stops, troubles. */
export function signupNotices(c: SignupCounts): SignupNotice[] {
  return [
    ...(c.preview.length ? [{ kind: 'preview' as const, ways: c.preview }] : []),
    ...c.stops.filter((s) => s.stopped).map((s) => ({ kind: 'stopped' as const, way: s.way, max: s.max })),
    ...c.troubles.map((t) => ({ kind: 'trouble' as const, way: t.way, reason: t.reason, count: t.count })),
  ];
}
