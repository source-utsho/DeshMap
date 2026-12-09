'use client';

// SLOT — owner: the share session. The props are final.
//
// Sharing (docs/SPEC.md §10): the phone's own share sheet first (it lists WhatsApp, Facebook,
// Messenger …); where there is none, or it fails, a small menu — WhatsApp, Facebook, copy the link,
// and the share picture. The shared address carries the page's Open Graph tags and its card
// (/api/card/[kind]/[id]), so the link unfurls with the picture in chat apps.

import { Copy, Image as ImageIcon, MessageCircle, Share2, Users, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/Toast';
import { facebookUrl, shareUrl, whatsappUrl } from './links';
import { cardPath, type CardKind } from './metadata';

export type ShareKind = CardKind;

export interface ShareButtonProps {
  kind: ShareKind;
  /** place id, record id, firm id or office id. */
  id: string;
  /** The headline shared with the link, in the page's language. */
  title: string;
  /** Only the icon (its name is the label): for a row with no room, the map's sheet. */
  iconOnly?: boolean;
  className?: string;
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No clipboard API (an http page, an old WebView): the old way.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

const ITEM = 'pressable flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-body text-fg no-underline hover:bg-surface-2 focus-visible:bg-surface-2';

export function ShareButton({ kind, id, title, iconOnly = false, className }: ShareButtonProps) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        button.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const share = async () => {
    if (open) {
      close();
      return;
    }
    const link = shareUrl(window.location.origin, window.location.pathname, kind, id, lang);
    setUrl(link);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: t('share.text', { title }), url: link });
        return;
      } catch (error) {
        // Closing the share sheet is not an error; anything else falls back to the menu.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    setOpen(true);
  };

  const onCopy = async () => {
    const ok = await copy(url);
    toast(ok ? t('share.copied') : t('share.failed'));
    close();
  };

  const text = t('share.text', { title });
  return (
    <div className={cn('relative', className)}>
      <button
        ref={button}
        type="button"
        className={buttonClass('outline', iconOnly ? 'w-11 px-0' : undefined)}
        aria-label={iconOnly ? t('share.button') : undefined}
        title={iconOnly ? t('share.button') : undefined}
        onClick={() => void share()}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-testid="share-button"
        data-share-kind={kind}
        data-share-id={id}
      >
        <Share2 aria-hidden className="size-5" />
        {!iconOnly && t('share.button')}
      </button>
      {open && (
        <>
          {/* On a phone the menu rises from the bottom like the system's own sheet. */}
          <div aria-hidden className="fixed inset-0 z-40 bg-fg/20 sm:hidden" onClick={() => close(false)} />
          <div
            ref={panel}
            id={panelId}
            role="group"
            aria-label={t('share.menu.label')}
            data-testid="share-menu"
            className="fixed inset-x-3 bottom-3 z-50 rounded-card border border-line bg-surface p-2 shadow-float sm:absolute sm:inset-x-auto sm:top-full sm:bottom-auto sm:left-0 sm:mt-2 sm:w-72"
          >
            <div className="flex items-center justify-between px-3 pt-1 pb-2 sm:hidden">
              <span className="text-small font-medium text-muted">{t('share.menu.label')}</span>
              <button type="button" className="pressable tap -mr-2 inline-flex items-center justify-center rounded-full hover:bg-surface-2" onClick={() => close()} aria-label={t('share.menu.close')}>
                <X aria-hidden className="size-5" />
              </button>
            </div>
            <a href={whatsappUrl(text, url)} target="_blank" rel="noopener noreferrer" className={ITEM} data-share="whatsapp" onClick={() => close(false)}>
              <MessageCircle aria-hidden className="size-5 flex-none text-accent" />
              {t('share.menu.whatsapp')}
            </a>
            <a href={facebookUrl(url)} target="_blank" rel="noopener noreferrer" className={ITEM} data-share="facebook" onClick={() => close(false)}>
              <Users aria-hidden className="size-5 flex-none text-accent" />
              {t('share.menu.facebook')}
            </a>
            <button type="button" className={ITEM} data-share="copy" onClick={() => void onCopy()}>
              <Copy aria-hidden className="size-5 flex-none text-accent" />
              {t('share.menu.copy')}
            </button>
            <a href={cardPath(kind, id, lang)} target="_blank" rel="noopener" className={ITEM} data-share="image" onClick={() => close(false)}>
              <ImageIcon aria-hidden className="size-5 flex-none text-accent" />
              {t('share.menu.image')}
            </a>
          </div>
        </>
      )}
    </div>
  );
}
