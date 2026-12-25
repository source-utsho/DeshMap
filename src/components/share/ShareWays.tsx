'use client';

// Sending a link: the phone's own share sheet and, where there is none, the ways to do it as rows of
// a menu. For the share button of a page and for the menu of a post.

import { Copy, MessageCircle, Users } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { useToast } from '@/components/ui/Toast';
import { copyText } from './copy';
import { facebookUrl, whatsappUrl } from './links';

/** Hands a link to the phone's own share sheet. False where there is none or it fails: then the rows below are shown. */
export async function phoneShare(data: { title: string; text: string; url: string }): Promise<boolean> {
  if (typeof navigator.share !== 'function') return false;
  try {
    await navigator.share(data);
    return true;
  } catch (error) {
    // Closing the share sheet is not an error.
    return error instanceof DOMException && error.name === 'AbortError';
  }
}

export const SHARE_ROW = 'pressable flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-body text-fg no-underline hover:bg-surface-2 focus-visible:bg-surface-2';

export interface ShareWaysProps {
  /** The headline shared with the link. */
  title: string;
  url: string;
  /** Chosen; `refocus`: the visitor is still here, so the focus goes back to what opened the menu. */
  onDone: (refocus: boolean) => void;
}

export function ShareWays({ title, url, onDone }: ShareWaysProps) {
  const { t } = useI18n();
  const toast = useToast();
  const copy = async () => {
    toast((await copyText(url)) ? t('share.copied') : t('share.failed'));
    onDone(true);
  };
  return (
    <>
      <a href={whatsappUrl(t('share.text', { title }), url)} target="_blank" rel="noopener noreferrer" className={SHARE_ROW} data-share="whatsapp" onClick={() => onDone(false)}>
        <MessageCircle aria-hidden className="size-5 flex-none text-accent" />
        {t('share.menu.whatsapp')}
      </a>
      <a href={facebookUrl(url)} target="_blank" rel="noopener noreferrer" className={SHARE_ROW} data-share="facebook" onClick={() => onDone(false)}>
        <Users aria-hidden className="size-5 flex-none text-accent" />
        {t('share.menu.facebook')}
      </a>
      <button type="button" className={SHARE_ROW} data-share="copy" onClick={() => void copy()}>
        <Copy aria-hidden className="size-5 flex-none text-accent" />
        {t('share.menu.copy')}
      </button>
    </>
  );
}
