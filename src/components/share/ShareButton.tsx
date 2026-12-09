'use client';

// SLOT — owner: the share session. The props are final; replace the body.
// TODO(share): share sheet (native share → WhatsApp / Facebook / copy link), the share card
// (/api/card/[kind]/[id]) and Open Graph tags. This stub uses the device's share sheet where
// there is one and copies the link otherwise.

import { Share2 } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

export type ShareKind = 'place' | 'work' | 'firm' | 'office';

export interface ShareButtonProps {
  kind: ShareKind;
  /** place id, record id, firm id or office id. */
  id: string;
  /** The headline shared with the link, in the page's language. */
  title: string;
  className?: string;
}

export function ShareButton({ kind, id, title, className }: ShareButtonProps) {
  const { t } = useI18n();
  const toast = useToast();
  const share = async () => {
    const url = window.location.href.split('#')[0];
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        // Closing the share sheet is not an error.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast(t('share.copied'));
    } catch {
      toast(t('share.failed'));
    }
  };
  return (
    <Button
      variant="outline"
      icon={<Share2 aria-hidden className="size-5" />}
      onClick={() => void share()}
      data-testid="share-button"
      data-share-kind={kind}
      data-share-id={id}
      className={className}
    >
      {t('share.button')}
    </Button>
  );
}
