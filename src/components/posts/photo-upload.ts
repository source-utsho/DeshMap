// One photo of a post on its way to the server (POST /api/posts/photo), and what became of it. By
// XMLHttpRequest, as fetch does not say how much has gone: on a slow network a photo takes minutes, and
// only one that stands still has failed.

import { WRITTEN_BY } from '@/lib/posts/types';
import type { DraftProblem } from './post-draft';

/** Nothing has moved for this long: the member can try again. */
const STANDSTILL_MS = 30_000;

/** When a limit is over, to the full minute: limits end on one, and the answer was a moment on its way. */
export const overAt = (retryAfter: unknown): number => Math.round((Date.now() + (Number(retryAfter) || 60) * 1000) / 60_000) * 60_000;

export type Uploaded = { photoId: string } | { unusable: true } | DraftProblem;

/** `by`: the member who took it (WRITTEN_BY). */
export function uploadPhoto(picture: Blob, by: string | undefined, onPct: (pct: number) => void): Promise<Uploaded> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout>;
    const moved = () => {
      clearTimeout(timer);
      timer = setTimeout(() => request.abort(), STANDSTILL_MS);
    };
    const end = (became: Uploaded) => {
      clearTimeout(timer);
      resolve(became);
    };
    request.open('POST', '/api/posts/photo');
    request.setRequestHeader('content-type', picture.type || 'image/jpeg');
    if (by) request.setRequestHeader(WRITTEN_BY, by);
    request.responseType = 'json';
    request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      moved();
      if (lengthComputable) onPct(Math.min(99, Math.floor((loaded / total) * 100)));
    };
    request.onload = () => end(answerOf(request));
    request.onerror = () => end({ key: 'network' });
    request.onabort = () => end({ key: 'network' });
    moved();
    request.send(picture);
  });
}

/** Only an answer of our own server is one: a tunnel or a hotel's sign-in page can answer in its place. */
function answerOf(request: XMLHttpRequest): Uploaded {
  const { status } = request;
  const said = request.response as { photoId?: unknown; type?: unknown; retryAfter?: unknown } | null;
  if (status >= 200 && status < 300) return typeof said?.photoId === 'string' ? { photoId: said.photoId } : { key: 'network' };
  if (status === 401) return { key: 'signedOut' };
  if (said?.type === 'blocked') return { key: 'blocked' };
  if (said?.type === 'another_member') return { key: 'another' };
  if (said?.type === 'too_many_unsent') return { key: 'unsent' };
  if (status === 429) return { key: 'photos', from: overAt(said?.retryAfter ?? request.getResponseHeader('retry-after')) };
  return status === 413 || status === 415 || status === 422 ? { unusable: true } : { key: 'failed' };
}
