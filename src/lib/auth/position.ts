// A member's exact position (network step 2, SPEC B30, B32; PLAN §2 m). Sent by a signed-in member
// who pressed "Where I am now" (use 'area'); C9 adds 'here' ("Keep my area where I am"). The
// server checks it, finds the place itself (the phone's own answer is neither trusted nor used),
// and keeps only the latest one per member, locked like an email or a number: one row of
// app.member_position, replaced, never added to. Nobody is shown it; nothing in step 2 unlocks it.
//
// Coordinates must not reach a log. They never travel in an address or a limit key, this module
// logs nothing, and an error that could carry them is replaced by one that does not. In Postgres:
// the row written holds only the locked bytes; the one statement that carries the point in clear is
// the place lookup (placeOfPosition), run in a transaction that sets the logging of statement
// parameters to nothing (docs/handoff/84-net2-c8a-position-store.md says what the server logs).

import 'server-only';
import { z } from 'zod';
import { placeAtPoint } from '../contrib/places';
import type { PlaceOfPoint } from '../contrib/store';
import { sql as defaultSql, type Sql } from '../db';
import type { LastPlace } from '../map/last-place';
import { COUNTRY } from '../map/nearme';
import { areaPlace, setArea } from './area';
import { contactKeys, lock, type ContactKeys } from './contact';

/** What a position is sent for. C9 adds 'here' ("Keep my area where I am", refused unless it is on). */
export const POSITION_USES = ['area'] as const;
export type PositionUse = (typeof POSITION_USES)[number];

/** Coarser than this says too little about where the member is (PLAN §2 m). */
export const MAX_ACCURACY_M = 2_000;
/** How far the phone's time may be from the server's, either way. */
export const MAX_SKEW_MS = 10 * 60_000;

/** What is kept, locked: where, how accurate (metres) and when (the phone's time, ms since 1970). */
export interface Position {
  lat: number;
  lng: number;
  accuracy: number;
  at: number;
}

/** The body of POST /api/auth/position. Strict: nothing else may come with a position. */
export const PositionBody = z
  .object({
    lat: z.number().finite(),
    lng: z.number().finite(),
    accuracy: z.number().finite().nonnegative(),
    at: z.number().int().positive(),
    use: z.enum(POSITION_USES),
  })
  .strict();

export type PositionRefusal = 'invalid' | 'outside' | 'too_coarse' | 'stale';

export type PositionCheck = { ok: true; use: PositionUse; position: Position } | { ok: false; reason: PositionRefusal };

/** Whether DeshMap takes this position at all: its shape, the country's box, the accuracy, the time. */
export function checkPosition(input: unknown, now: number = Date.now()): PositionCheck {
  const parsed = PositionBody.safeParse(input);
  if (!parsed.success) return { ok: false, reason: 'invalid' };
  const { lat, lng, accuracy, at, use } = parsed.data;
  const [w, s, e, n] = COUNTRY;
  if (!(lng >= w && lng <= e && lat >= s && lat <= n)) return { ok: false, reason: 'outside' };
  if (accuracy > MAX_ACCURACY_M) return { ok: false, reason: 'too_coarse' };
  if (Math.abs(now - at) > MAX_SKEW_MS) return { ok: false, reason: 'stale' };
  return { ok: true, use, position: { lat, lng, accuracy, at } };
}

/** The place an area is set to from a position: the upazila (or city corporation), else the district. */
export function areaTargetOf(place: PlaceOfPoint): string | null {
  return place.upazilaId ?? place.districtId;
}

/**
 * The union, upazila and district the position lies in, from the live pub. The only statement that
 * carries the point in clear: its transaction sets parameter logging to nothing, so a server later
 * set to log slow or failed statements writes "$1, $2" and not the numbers. A failure is reported
 * without the database's error, which carries the statement's parameters.
 */
export async function placeOfPosition(position: Position, db: Sql = defaultSql): Promise<PlaceOfPoint> {
  try {
    return (await db.begin(async (tx) => {
      await tx`set local log_parameter_max_length = 0`;
      await tx`set local log_parameter_max_length_on_error = 0`;
      return placeAtPoint(position.lng, position.lat, tx as unknown as Sql);
    })) as PlaceOfPoint;
  } catch {
    throw new Error('position: the place lookup failed');
  }
}

/** Keeps the member's latest position, locked; a newer one replaces the row (B32). */
export async function storePosition(accountId: string, position: Position, { db = defaultSql, keys = contactKeys() }: { db?: Sql; keys?: ContactKeys } = {}): Promise<void> {
  const locked = lock('position', JSON.stringify({ lat: position.lat, lng: position.lng, accuracy: position.accuracy, at: position.at }), keys);
  await db`
    insert into app.member_position (account_id, locked, sent_at) values (${accountId}, ${locked}, now())
    on conflict (account_id) do update set locked = excluded.locked, sent_at = excluded.sent_at`;
}

/** Whether a position is stored, and when it was last sent: all the account page shows (B34). */
export async function positionInfo(accountId: string, db: Sql = defaultSql): Promise<{ sentAt: string } | null> {
  const [row] = await db<{ sent_at: Date }[]>`select sent_at from app.member_position where account_id = ${accountId}`;
  return row ? { sentAt: row.sent_at.toISOString() } : null;
}

/**
 * Deletes the stored position and turns "Keep my area where I am" off in one statement, or the
 * next fix would store a new one (PLAN §4). True when there was one. C9's "off" also clears the
 * "here now" place and its follow.
 */
export async function deletePosition(accountId: string, db: Sql = defaultSql): Promise<boolean> {
  const [row] = await db<{ deleted: number }[]>`
    with gone as (delete from app.member_position where account_id = ${accountId} returning 1),
         off as (update app.account set here_on = false where account_id = ${accountId} and here_on returning 1)
    select (select count(*)::int from gone) as deleted`;
  return row.deleted > 0;
}

export type ReceivedPosition =
  | { ok: true; use: 'area'; area: LastPlace; followed: boolean; union: LastPlace | null }
  | { ok: false; reason: PositionRefusal | 'not_found' | 'blocked' };

/**
 * A position sent by a signed-in member: checked, placed, used, then kept. Refused (abroad, at sea,
 * too coarse, too old, malformed): nothing is stored and nothing changes. For 'area' the upazila
 * becomes the area (and is followed); the union is answered, to be offered one tap away. Writes go
 * to `db`; places are read from the live pub.
 */
export async function receivePosition(
  owner: { accountId: string; identityId: string },
  input: unknown,
  { db = defaultSql, keys = contactKeys(), now = Date.now() }: { db?: Sql; keys?: ContactKeys; now?: number } = {},
): Promise<ReceivedPosition> {
  const checked = checkPosition(input, now);
  if (!checked.ok) return checked;
  const place = await placeOfPosition(checked.position);
  const target = areaTargetOf(place);
  if (!target) return { ok: false, reason: 'outside' };
  // Only 'area' exists so far; C9 branches here for 'here'.
  const set = await setArea(owner, target, db);
  if (!set.ok) return { ok: false, reason: set.reason === 'not_a_place' ? 'outside' : set.reason };
  if (!set.area) return { ok: false, reason: 'outside' };
  await storePosition(owner.accountId, checked.position, { db, keys });
  const union = place.unionId ? await areaPlace(place.unionId) : null;
  return { ok: true, use: 'area', area: set.area, followed: set.followed, union };
}
