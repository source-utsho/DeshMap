'use client';

// The way back to a post that was begun with a photo and whose sheet was closed: at the shutter of the
// camera view and on /capture, where no "Post" button stands that would open it.

import { useI18n } from '@/components/providers/I18nProvider';
import { formatCount } from '@/lib/format';
import { MAX_PHOTOS } from '@/lib/contrib/rules';
import { Picture } from './Picture';
import type { DraftPhoto } from './post-draft';

export function FinishButton({ photos, onClick }: { photos: readonly DraftPhoto[]; onClick: () => void }) {
  const { t, lang } = useI18n();
  const last = photos.at(-1);
  return (
    <button type="button" onClick={onClick} className="pressable flex min-h-14 w-full items-center gap-3 rounded-card border border-accent bg-surface px-2.5 py-1.5 text-left text-body font-semibold text-fg shadow-[var(--float-shadow)]" data-testid="shot-finish">
      {last && <Picture key={last.id} picture={last.picture} alt="" className="size-11 flex-none rounded-lg object-cover" />}
      <span className="min-w-0 flex-1">{t('compose.shot.finish')}</span>
      {last && (
        <span className="num flex-none text-small font-normal text-muted">
          {formatCount(photos.length, lang)}/{formatCount(MAX_PHOTOS, lang)}
        </span>
      )}
    </button>
  );
}
