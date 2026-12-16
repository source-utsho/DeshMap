// The shutter's still (docs/DESIGN.md "Camera view", Controls): one frame of the live video drawn on
// the phone into a JPEG. Nothing here sends anything; the capture flow uploads it only on "পাঠান".

import type { Fix as CaptureFix } from '@/lib/contrib/confirm';
import { GPS_LIST_M } from './ar-math';

/** The still's long side is at most this (px); the upload itself is fitted again by the flow. */
export const MAX_FRAME_PX = 2048;

/** The video's own size, scaled down to MAX_FRAME_PX on the long side; null before it has a picture. */
export function frameSize(width: number, height: number, max = MAX_FRAME_PX): { width: number; height: number } | null {
  if (!(width > 0 && height > 0)) return null;
  const k = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/**
 * The position handed to the flow: only a good one. A rough fix (worse than GPS_LIST_M) may put the
 * phone at another work, so the flow then starts without it (search, and no "Pin it here").
 */
export function shotFix(fix: { lngLat: readonly [number, number]; accuracy: number } | null): CaptureFix | null {
  if (!fix || !(fix.accuracy >= 0) || fix.accuracy > GPS_LIST_M) return null;
  return { lng: fix.lngLat[0], lat: fix.lngLat[1], accuracy: fix.accuracy };
}

/** The frame showing now, as a JPEG; null when the video has no picture yet. */
export function grabFrame(video: HTMLVideoElement, quality = 0.9): Promise<Blob | null> {
  const size = frameSize(video.videoWidth, video.videoHeight);
  if (!size) return Promise.resolve(null);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.drawImage(video, 0, 0, size.width, size.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}
