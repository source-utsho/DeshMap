// The photos of posts on the server (docs/specs/network-3-posts, C11 to C17, C74; PLAN §2 f, g). A
// photo is uploaded on its own; put into a post with the place it was taken in; served by the state of
// that post; blurred by its member; and its files are destroyed once no row names them.
//
// The exact position is opened by nobody here. It comes in with the post, gives the name of a place
// and one yes or no, and is kept locked under the photo's own id (C14). No answer, error, log line or
// limit's key holds it: a refused one is told by the photo's id and a reason. In clear it is kept only
// in the pin of a member who asked for one with "Pin it here" (C16), as in every pin.
//
// Files: a new one is written before the row that names it, and its name stands in app.photo_trash
// before that, due in an hour: a server that stops in between leaves no picture on the disk for good.
// The row takes the name out of the trash, and a name that leaves a row goes into it, both by the
// table's own trigger, in the same transaction (migration 170). The files of what is due are destroyed
// here or by the worker's next round.

import 'server-only';
import { z } from 'zod';
import { lock, type ContactKeys } from '../auth/contact';
import { logNoValues, placeOfPosition } from '../auth/position';
import { PIN_HERE_MAX_ACCURACY_METRES, PIN_HERE_ZOOM } from '../contrib/confirm';
import { processPhoto, type EncodedImage } from '../contrib/image';
import { LIMITS } from '../contrib/limits';
import { MAX_PENDING_PER_IDENTITY, PHOTO_TAGS, pinInBangladesh, roundCoord, type PhotoTag } from '../contrib/rules';
import { deletePhotoFiles, newStoredName, readPhotoFile, uploadsDir, writePhotoFiles } from '../contrib/storage';
import { countPending, createContribution } from '../contrib/store';
import type { WorkFull } from '../data/works';
import { sql as defaultSql, type Sql } from '../db';
import { quietly } from '../db/quietly';
import { rateLimit } from '../http/rate-limit';
import { IDENTITY_ID, newIdentityId } from '../identity/token';
import { takenAtSite } from './at-site';
import { blurRegions, type BlurRect } from './blur';
import { checkPhotoPosition, MAX_PHOTO_AGE_MS, PhotoPositionBody, type PhotoPosition, type PhotoPositionRefusal } from './photo-position';
import type { PostSettings } from './settings';
import type { PostState } from './types';
import { shownWhere } from './visible';

/** Where the rows and the files are: the app's own unless a test gives others. */
export interface PhotoContext {
  db?: Sql;
  dir?: string;
}

/* ───────────── uploading one ───────────── */

export interface StoredPhoto {
  photoId: string;
  width: number;
  height: number;
}

/**
 * Writes the files of a new picture and then, in one transaction, the row that takes their name. False
 * when `write` says that no row took it, and thrown on when it fails: the files are gone again then.
 */
async function storeFiles<T>(
  { full, thumb }: { full: EncodedImage; thumb: EncodedImage },
  write: (storedName: string, tx: Sql) => Promise<T | false>,
  { db, dir }: Required<PhotoContext>,
): Promise<T | false> {
  const storedName = newStoredName();
  // Long enough for the slowest write, and no longer than a clear picture may lie there unseen.
  await db`insert into app.photo_trash (stored_name, since) values (${storedName}, now() + interval '1 hour')`;
  let made: T | false = false;
  try {
    await writePhotoFiles(storedName, full.data, thumb.data, dir);
    made = await quietly((tx) => write(storedName, tx), db);
  } finally {
    if (made === false) await destroyFiles([storedName], { db, dir });
  }
  return made;
}

/** Stores a member's picture, made anew at two sizes, in no post yet. Throws PhotoError for what is no picture we take. */
export async function storePostPhoto(bytes: Buffer, accountId: string, { db = defaultSql, dir = uploadsDir() }: PhotoContext = {}): Promise<StoredPhoto> {
  // What the file itself says of its time and place is not used: the phone gives both with the post.
  const made = await processPhoto(bytes);
  const { full, thumb } = made;
  const photoId = newIdentityId();
  await storeFiles(
    made,
    (storedName, tx) => tx`
      insert into app.post_photo (photo_id, account_id, stored_name, width, height, bytes, thumb_width, thumb_height, thumb_bytes)
      values (${photoId}, ${accountId}, ${storedName}, ${full.width}, ${full.height}, ${full.data.length}, ${thumb.width}, ${thumb.height}, ${thumb.data.length})`,
    { db, dir },
  );
  return { photoId, width: full.width, height: full.height };
}

/** How many photos this member has uploaded that are in no post. */
export async function countUnsent(accountId: string, db: Sql = defaultSql): Promise<number> {
  const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.post_photo where account_id = ${accountId} and post_id is null`;
  return n;
}

/* ───────────── putting them into a post ───────────── */

/** One photo in the body of a post: an upload of this member's, where the phone was, and when it was taken. */
export const NewPhotoBody = z
  .object({
    photoId: z.string().regex(IDENTITY_ID),
    /** Left out, it is refused by name (`no_position`): the one fault here that a member can come to. */
    position: PhotoPositionBody.omit({ takenAt: true }).nullish(),
    takenAt: PhotoPositionBody.shape.takenAt,
    /** Of a work only. */
    tag: z.enum(PHOTO_TAGS).nullish(),
    /** "Pin it here" was ticked for this photo. */
    pinHere: z.boolean().optional(),
  })
  .strict();
export type NewPhoto = z.infer<typeof NewPhotoBody>;

export type PhotoRefusal = PhotoPositionRefusal | 'no_position';

/** A photo whose position was taken, with the place it names. */
export interface PlacedPhoto {
  photoId: string;
  position: PhotoPosition;
  /** What everybody reads: the union, or the upazila alone (`rough`). Null where the outlines know no more than the district. */
  placeId: string | null;
  rough: boolean;
  /** The page of a post that is for "here". */
  pageId: string;
  tag: PhotoTag | null;
  pinHere: boolean;
}

/** A position at least this good says which union the phone was in; a rougher one says the upazila alone (C12). */
const UNION_MAX_ACCURACY_M = 1_000;
/** A point that no outline holds is taken for the nearest upazila this near, or as near as the phone was sure of itself. */
const EDGE_M = 1_000;

async function placeOf(position: PhotoPosition): Promise<Pick<PlacedPhoto, 'placeId' | 'rough' | 'pageId'> | null> {
  const near = await placeOfPosition(position, undefined, { nearM: Math.max(EDGE_M, position.accuracy) });
  const union = position.accuracy <= UNION_MAX_ACCURACY_M ? near.unionId : null;
  const placeId = union ?? near.upazilaId;
  const pageId = placeId ?? near.districtId;
  return pageId === null ? null : { placeId, rough: union === null, pageId };
}

/** Checks each photo's position and finds its place, or names the first photo that is refused and why. Before the post's transaction. */
export async function placePhotos(
  photos: readonly NewPhoto[],
  { photoMaxAccuracyM: maxAccuracyM, photoMaxAgeSec: maxAgeSec }: PostSettings,
  now: Date,
): Promise<{ ok: true; photos: PlacedPhoto[] } | { ok: false; reason: PhotoRefusal; photoId: string }> {
  const placed: PlacedPhoto[] = [];
  for (const { photoId, position, takenAt, tag, pinHere } of photos) {
    if (!position) return { ok: false, reason: 'no_position', photoId };
    const checked = checkPhotoPosition({ ...position, takenAt }, { maxAccuracyM, maxAgeSec, now: now.getTime() });
    if (!checked.ok) return { ok: false, reason: checked.reason, photoId };
    const place = await placeOf(checked.value);
    if (!place) return { ok: false, reason: 'outside', photoId };
    placed.push({ photoId, position: checked.value, ...place, tag: tag ?? null, pinHere: pinHere === true });
  }
  return { ok: true, photos: placed };
}

/** What a post on a work needs to know of it (getWork). */
type WorkSites = Pick<WorkFull, 'recordId' | 'siteKind' | 'places'>;

/**
 * Puts the photos into the post just written, in its transaction: each has to be this member's own and
 * in no post. False when one is not; the caller then undoes the transaction.
 */
export async function attachPhotos(
  tx: Sql,
  photos: readonly PlacedPhoto[],
  { postId, accountId, work, keys }: { postId: string; accountId: string; work: WorkSites | null; keys: ContactKeys },
): Promise<boolean> {
  for (const [i, { photoId, position, placeId, rough, tag }] of photos.entries()) {
    const { lat, lng, accuracy, at, takenAt } = position;
    const spot = lock({ kind: 'photo', id: photoId }, JSON.stringify({ lat, lng, accuracy, at }), keys);
    const put = await tx`
      update app.post_photo
         set post_id = ${postId}, seq = ${i + 1}, tag = ${work ? tag : null}, taken_at = ${new Date(takenAt)}, place_id = ${placeId}, rough = ${rough},
             at_site = ${work !== null && takenAtSite(position, work.places)}, spot = ${spot}
       where photo_id = ${photoId} and account_id = ${accountId} and post_id is null`;
    if (put.count !== 1) return false;
  }
  return true;
}

/** The device a pin is offered from, and its network address as a limit's key (ipKey): today's limits of a pin count both. */
export interface PinDevice {
  identityId: string;
  address: string;
}

/**
 * "Pin it here" (C16), in the post's transaction: the best position ticked becomes a pin that waits for
 * a moderator, as one from today's capture flow does and under the same rules: a work with no pin or
 * line of its own that is not a purchase (captureWork), a position good to 50 m, the limits of a device.
 * False when one of them does not hold: the post is made without it.
 */
export async function offerPin(
  tx: Sql,
  photos: readonly PlacedPhoto[],
  { accountId, work, device, now }: { accountId: string; work: WorkSites | null; device: PinDevice | null; now: Date },
): Promise<boolean> {
  const [best] = photos.filter((photo) => photo.pinHere).map((photo) => photo.position).sort((a, b) => a.accuracy - b.accuracy);
  if (!best || !device || !work || work.siteKind === 'purchase' || work.places.some((place) => place.placeKey && place.geometry)) return false;
  if (!(best.accuracy <= PIN_HERE_MAX_ACCURACY_METRES) || !pinInBangladesh([best.lng, best.lat])) return false;

  const { identityId, address } = device;
  const limits = [
    { ...LIMITS.contribIp, key: address },
    { ...LIMITS.contribIdentity, key: identityId },
    { ...LIMITS.contribIdentityDay, key: identityId },
  ];
  for (const limit of limits) if (!(await rateLimit(limit, tx, now)).allowed) return false;
  if ((await countPending({ identityId, accountId }, tx)) >= MAX_PENDING_PER_IDENTITY) return false;

  // The one write that carries a position in clear.
  await logNoValues(tx);
  const pin = { kind: 'pin', lng: roundCoord(best.lng), lat: roundCoord(best.lat), zoom: PIN_HERE_ZOOM, accuracy: Math.round(best.accuracy * 10) / 10 } as const;
  await createContribution({ identityId, accountId, recordId: work.recordId, item: pin }, tx);
  return true;
}

/* ───────────── who gets one ───────────── */

export interface PhotoToServe {
  storedName: string;
  /** Its member; null: gone, and the post was left up. */
  accountId: string | null;
  /** The state of its post; null: it is in none yet. */
  postState: PostState | null;
  /** Its post is shown to everybody (visible.ts). */
  shown: boolean;
}

export async function photoToServe(photoId: string, db: Sql = defaultSql): Promise<PhotoToServe | null> {
  if (!IDENTITY_ID.test(photoId)) return null;
  const [row] = await db<{ stored_name: string; account_id: string | null; state: PostState | null; shown: boolean }[]>`
    select f.stored_name, f.account_id, p.state, coalesce(${shownWhere('p')}, false) as shown
      from app.post_photo f left join app.post p on p.post_id = f.post_id
     where f.photo_id = ${photoId}`;
  return row ? { storedName: row.stored_name, accountId: row.account_id, postState: row.state, shown: row.shown } : null;
}

/** Whether this reader may have the picture (C74): everybody while its post is shown; then its member and a moderator; a removed one a moderator alone. */
export function photoAccess(photo: PhotoToServe, reader: { accountId: string | null; moderator: boolean }): boolean {
  if (photo.shown) return true;
  const own = photo.accountId !== null && photo.accountId === reader.accountId;
  if (photo.postState === null) return own;
  return reader.moderator || (own && photo.postState !== 'removed');
}

/* ───────────── the member's own blur ───────────── */

/** How often a blur starts again on the picture that another one has put there meanwhile. */
const BLUR_TRIES = 5;

/**
 * Blurs parts of a member's own photo for good (C17): the blurred picture takes the place of the clear
 * one, whose files are destroyed at once, with the clear copy kept for somebody else's request (C48).
 * Null for a photo that is not theirs, is gone, or is in a post a moderator has removed. Throws as
 * blurRegions does.
 */
export async function blurOwnPhoto(
  { accountId, photoId, spots }: { accountId: string; photoId: string; spots: readonly BlurRect[] },
  { db = defaultSql, dir = uploadsDir() }: PhotoContext = {},
): Promise<{ storedName: string } | null> {
  for (let i = 0; i < BLUR_TRIES; i++) {
    const photo = await photoToServe(photoId, db);
    if (photo?.accountId !== accountId || photo.postState === 'removed') return null;
    const picture = await readPhotoFile(photo.storedName, 'full', dir);
    if (!picture) continue; // another blur has just destroyed it: the next look finds that one's picture
    const blurred = await blurRegions(picture, spots);
    const { full, thumb } = blurred;
    const put = await storeFiles(
      blurred,
      async (storedName, tx) => {
        const { count } = await tx`
          update app.post_photo
             set stored_name = ${storedName}, clear_name = null, width = ${full.width}, height = ${full.height}, bytes = ${full.data.length},
                 thumb_width = ${thumb.width}, thumb_height = ${thumb.height}, thumb_bytes = ${thumb.data.length}
           where photo_id = ${photoId} and account_id = ${accountId} and stored_name = ${photo.storedName}`;
        // The photo was deleted meanwhile, or blurred by another request.
        if (count !== 1) return false;
        // What the trigger has put there for this update: its lines carry the transaction's time.
        const gone = await tx<{ stored_name: string }[]>`select stored_name from app.photo_trash where since = now()`;
        return { storedName, gone: gone.map((r) => r.stored_name) };
      },
      { db, dir },
    );
    if (put) {
      await destroyFiles(put.gone, { db, dir });
      return { storedName: put.storedName };
    }
  }
  return null;
}

/* ───────────── destroying files ───────────── */

/** So many files in one round of the worker, a minute apart. */
const SWEEP_MAX = 500;

/** Destroys files that are in the trash, then their lines: one that cannot be destroyed keeps its line, for the next round. */
async function destroyFiles(names: readonly string[], { db, dir }: Required<PhotoContext>): Promise<{ destroyed: number; failed: number }> {
  let failed = 0;
  for (const name of names) {
    try {
      await deletePhotoFiles(name, dir);
      await db`delete from app.photo_trash where stored_name = ${name}`;
    } catch {
      failed += 1;
    }
  }
  return { destroyed: names.length - failed, failed };
}

/** An upload that is in no post lives a day. */
const unsentBefore = (now: Date) => new Date(now.getTime() - MAX_PHOTO_AGE_MS);

/** Whether sweepPhotos() has anything to do. False on a database without migration 170: the worker may start before it has run. */
export async function photosToSweep(now: Date = new Date(), db: Sql = defaultSql): Promise<boolean> {
  const [{ there }] = await db<{ there: boolean }[]>`select to_regclass('app.photo_trash') is not null as there`;
  if (!there) return false;
  const [{ waits }] = await db<{ waits: boolean }[]>`
    select exists (select 1 from app.photo_trash where since <= now()) or exists (select 1 from app.post_photo where post_id is null and created_at < ${unsentBefore(now)}) as waits`;
  return waits;
}

/** For the worker: forgets uploads that are in no post after a day, and destroys the files that are due. Whatever the switch of posts says. */
export async function sweepPhotos(now: Date = new Date(), { db = defaultSql, dir = uploadsDir() }: PhotoContext = {}): Promise<{ unsent: number; destroyed: number; failed: number }> {
  const { count: unsent } = await db`delete from app.post_photo where post_id is null and created_at < ${unsentBefore(now)}`;
  const trash = await db<{ stored_name: string }[]>`select stored_name from app.photo_trash where since <= now() order by since, stored_name limit ${SWEEP_MAX}`;
  return { unsent, ...(await destroyFiles(trash.map((r) => r.stored_name), { db, dir })) };
}
