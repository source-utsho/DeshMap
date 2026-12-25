// The browser side of this feature's requests: JSON calls that come back as { ok, code } (the
// problem `type` the server sent, or 'offline' / 'network'), and photo uploads with progress.
// Browser only (XMLHttpRequest, navigator).

import { MAX_UPLOAD_BYTES } from './rules';
import { sniffImageType, type ImageType } from './sniff';

export type CallResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; code: string };

async function codeOf(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { type?: unknown };
    if (typeof body.type === 'string') return body.type;
  } catch {
    // not JSON
  }
  return response.status === 429 ? 'rate_limited' : `http_${response.status}`;
}

export async function call<T = unknown>(url: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<CallResult<T>> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, status: 0, code: 'offline' };
  try {
    const response = await fetch(url, {
      method: init.method ?? 'POST',
      headers: { ...(init.body !== undefined && { 'content-type': 'application/json' }), ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!response.ok) return { ok: false, status: response.status, code: await codeOf(response) };
    const data = response.status === 204 ? (null as T) : ((await response.json()) as T);
    return { ok: true, status: response.status, data };
  } catch {
    return { ok: false, status: 0, code: 'network' };
  }
}

export interface UploadedPhoto {
  mediaId: string;
  width: number;
  height: number;
  capturedAt: string | null;
  hadGps: boolean;
}

/** Sends one photo as the request body; `onProgress` gets 0–100. Resolves like call(). */
export function uploadPhoto(file: Blob, onProgress: (pct: number) => void, signal?: AbortSignal): Promise<CallResult<UploadedPhoto>> {
  return new Promise((resolve) => {
    if (navigator.onLine === false) return resolve({ ok: false, status: 0, code: 'offline' });
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media');
    xhr.setRequestHeader('content-type', file.type || 'application/octet-stream');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    };
    xhr.onload = () => {
      const body = xhr.response as (UploadedPhoto & { type?: string }) | null;
      if (xhr.status >= 200 && xhr.status < 300 && body) {
        onProgress(100);
        resolve({ ok: true, status: xhr.status, data: body });
      } else {
        resolve({ ok: false, status: xhr.status, code: typeof body?.type === 'string' ? body.type : xhr.status === 429 ? 'rate_limited' : `http_${xhr.status}` });
      }
    };
    xhr.onerror = () => resolve({ ok: false, status: 0, code: 'network' });
    xhr.onabort = () => resolve({ ok: false, status: 0, code: 'aborted' });
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(file);
  });
}

/** The file's real type from its first bytes (the server decides again). */
export async function fileImageType(file: Blob): Promise<ImageType | null> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return sniffImageType(head);
}

/**
 * A photo too big to send as it is (over the server's limit) is made smaller here: drawn upright at
 * most 2,560 px and saved as JPEG. Its EXIF time and place are lost then; the server simply finds
 * none. Most phone photos are well under the limit and go as they are.
 */
export async function fitForUpload(file: File): Promise<Blob> {
  if (file.size <= MAX_UPLOAD_BYTES) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('could not shrink'))), 'image/jpeg', 0.88));
}
