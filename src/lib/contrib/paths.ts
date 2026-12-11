// Addresses of this feature. Pure; safe in the browser.

/** `/api/media/<id>` (and `?size=thumb` for the 480 px copy). */
export function mediaPath(mediaId: string, size: 'full' | 'thumb' = 'full'): string {
  return `/api/media/${encodeURIComponent(mediaId)}${size === 'thumb' ? '?size=thumb' : ''}`;
}

/** `/contribute/<recordId>`, optionally opened on one kind (`?add=photos`). */
export function contributePath(recordId: string, add?: 'pin' | 'photos' | 'report' | 'confirm'): string {
  return `/contribute/${encodeURIComponent(recordId)}${add ? `?add=${add}` : ''}`;
}
