// A member's exact position (network step 2, SPEC B30, B32; PLAN §2 m). Sent by a signed-in member
// who pressed "Where I am now" (use 'area'), or sent while "Keep my area where I am" is on (use
// 'here', C9: src/components/join/here-now.ts). The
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
import { nearestPlace, placeAtPoint } from '../contrib/places';
import type { PlaceOfPoint } from '../contrib/store';
import { sql as defaultSql, type Sql } from '../db';
import type { LastPlace } from '../map/last-place';
import { COUNTRY } from '../map/nearme';
import { areaPlace, setArea, setHere, type SetArea } from './area';
import { contactKeys, lock, type ContactKeys } from './contact';

/** What a position is sent for: the area ("Where I am now"), or "here now" (refused unless "Keep my area where I am" is on). */
export const POSITION_USES = ['area', 'here'] as const;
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
 * From here to the end of this transaction the server logs a slow or a failed statement without its
 * values: "$1, $2" and not the numbers. For the statements that carry a point in clear.
 */
export async function logNoValues(tx: Sql): Promise<void> {
  await tx`set local log_parameter_max_length = 0`;
  await tx`set local log_parameter_max_length_on_error = 0`;
}

/**
 * The union, upazila and district the position lies in, from the live pub. The only statements that
 * carry the point in clear: their transaction logs no values. A failure is reported without the
 * database's error, which carries them. `nearM` (network step 3, C12): a point that no outline holds
 * has the nearest upazila within so many metres, because embankments and chars lie at the edge of the
 * outlines and phones are off by metres. A member's area does without it.
 */
export async function placeOfPosition(position: Pick<Position, 'lat' | 'lng'>, db: Sql = defaultSql, { nearM = 0 }: { nearM?: number } = {}): Promise<PlaceOfPoint> {
  try {
    return (await db.begin(async (raw) => {
      const tx = raw as unknown as Sql;
      await logNoValues(tx);
      const place = await placeAtPoint(position.lng, position.lat, tx);
      const found = place.unionId ?? place.upazilaId ?? place.districtId;
      return found || !(nearM > 0) ? place : nearestPlace(position.lng, position.lat, nearM, tx);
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
 * Deletes the stored position and turns "Keep my area where I am" off (the account page's delete
 * button, B34: else the next fix would store a new one), which also clears the "here now" place and
 * its `auto` follow: the same transaction as turning it off (setHere). True when there was one.
 */
export async function deletePosition(accountId: string, db: Sql = defaultSql): Promise<boolean> {
  const off = await setHere({ accountId }, { on: false }, db);
  return off.ok && off.deleted === true;
}

export type ReceivedPosition =
  | { ok: true; use: 'area'; area: LastPlace; followed: boolean; union: LastPlace | null }
  | { ok: true; use: 'here'; here: LastPlace; followed: boolean }
  | { ok: false; reason: PositionRefusal | 'not_found' | 'blocked' | 'here_off' };

/**
 * A position sent by a signed-in member: checked, placed, used, then kept. Refused (abroad, at sea,
 * too coarse, too old, malformed): nothing is stored and nothing changes. For 'area' the upazila
 * becomes the area (and is followed); the union is answered, to be offered one tap away. For 'here'
 * (only while "Keep my area where I am" is on, else `here_off`) the upazila becomes the "here now"
 * place (setHere) and the area stays as it is. Writes go to `db`; places are read from the live pub.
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
  if (checked.use === 'here') {
    // The place and the position in one transaction, after setHere has locked the account row: a
    // position that races "off" is refused or deleted by it, never kept after it.
    return (await db.begin(async (tx) => {
      const set = await setHere(owner, { placeId: target }, tx as unknown as Sql);
      if (!set.ok) return { ok: false, reason: set.reason === 'not_a_place' ? 'outside' : set.reason };
      await storePosition(owner.accountId, checked.position, { db: tx as unknown as Sql, keys });
      return { ok: true, use: 'here', here: set.place!, followed: set.followed };
    })) as ReceivedPosition;
  }
  // The area and the position in one transaction, under the lock setArea takes, as for 'here': a
  // "Delete it" pressed at the same moment waits for both and then deletes the position, or comes
  // first and the position is kept after it, never deleted in between (C16 A3, review m5).
  const set = (await db.begin(async (t) => {
    const tx = t as unknown as Sql;
    const done = await setArea(owner, target, tx);
    if (done.ok && done.area) await storePosition(owner.accountId, checked.position, { db: tx, keys });
    return done;
  })) as SetArea;
  if (!set.ok) return { ok: false, reason: set.reason === 'not_a_place' ? 'outside' : set.reason };
  if (!set.area) return { ok: false, reason: 'outside' };
  const union = place.unionId ? await areaPlace(place.unionId) : null;
  return { ok: true, use: 'area', area: set.area, followed: set.followed, union };
}
