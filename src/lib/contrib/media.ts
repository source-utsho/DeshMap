// One uploaded photo, from bytes to a stored, servable WebP: processPhoto (checks, metadata read,
// re-encode) → random file names → files → the app.media row. And the purge of files nobody may
// see any more (for the worker).

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import { newIdentityId } from '../identity/token';
import { processPhoto } from './image';
import { deletePhotoFiles, newStoredName, uploadsDir, writePhotoFiles } from './storage';
import { deleteUnattached, filesToPurge, forgetDecidedGps, insertMedia } from './store';

export interface StoredUpload {
  mediaId: string;
  width: number;
  height: number;
  capturedAt: string | null;
  /** Whether the photo said where it was taken (the place itself is for moderators only). */
  hadGps: boolean;
}

export async function storeUpload(bytes: Buffer, identityId: string, db: Sql = defaultSql, dir = uploadsDir()): Promise<StoredUpload> {
  const photo = await processPhoto(bytes);
  const mediaId = newIdentityId();
  const storedName = newStoredName();
  await writePhotoFiles(storedName, photo.full.data, photo.thumb.data, dir);
  try {
    await insertMedia(
      {
        mediaId,
        identityId,
        storedName,
        width: photo.full.width,
        height: photo.full.height,
        bytes: photo.full.data.length,
        thumbWidth: photo.thumb.width,
        thumbHeight: photo.thumb.height,
        thumbBytes: photo.thumb.data.length,
        sourceType: photo.sourceType,
        sourceBytes: photo.sourceBytes,
        capturedAt: photo.capturedAt,
        gps: photo.gps,
      },
      db,
    );
  } catch (error) {
    await deletePhotoFiles(storedName, dir);
    throw error;
  }
  return { mediaId, width: photo.full.width, height: photo.full.height, capturedAt: photo.capturedAt?.toISOString() ?? null, hadGps: photo.gps !== null };
}

/** Deletes files of uploads never sent and of items decided against more than 30 days ago. */
export async function purgeMedia(now: Date = new Date(), db: Sql = defaultSql, dir = uploadsDir()): Promise<number> {
  const { unattached, decided } = await filesToPurge(now, db);
  for (const m of [...unattached, ...decided]) await deletePhotoFiles(m.storedName, dir);
  await deleteUnattached(unattached.map((m) => m.mediaId), db);
  await forgetDecidedGps(db);
  return unattached.length + decided.length;
}
