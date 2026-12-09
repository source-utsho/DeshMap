'use client';

// Follow a place, a work or a firm (docs/SPEC.md §9). The list lives on the device
// (src/lib/follow/device.ts); while alerts are on it is kept on the server too. A toggle: pressed
// means following. Props are the slot's (docs/ARCHITECTURE.md "Slots").

import { Bell, BellRing } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { followItem, unfollowItem, useFollowState, useHydrated } from '@/lib/follow/client';
import { isFollowing } from '@/lib/follow/state';
import { MAX_FOLLOWS, normaliseFollowId, type FollowKind } from '@/lib/follow/types';

export type { FollowKind };

export interface FollowButtonProps {
  kind: FollowKind;
  /** place id ("U-166"), the work's record id ("T-1048576"), or the firm id. */
  id: string;
  className?: string;
}

export function FollowButton({ kind, id, className }: FollowButtonProps) {
  const { t } = useI18n();
  const toast = useToast();
  const state = useFollowState();
  const ready = useHydrated();
  const canonical = normaliseFollowId(kind, id);
  const following = canonical !== null && isFollowing(state, kind, canonical);

  const toggle = () => {
    if (!canonical) return;
    if (following) {
      unfollowItem(kind, canonical);
      toast(t('follow.toast.unfollowed'));
      return;
    }
    const outcome = followItem(kind, canonical);
    if (outcome === 'full') toast(t('follow.toast.full', { n: MAX_FOLLOWS }), { duration: 8000 });
    else if (outcome === 'added') toast(t('follow.toast.followed'), { duration: 7000 });
  };

  return (
    <Button
      variant={following ? 'outline' : 'soft'}
      icon={following ? <BellRing aria-hidden className="size-5 text-accent" /> : <Bell aria-hidden className="size-5" />}
      onClick={toggle}
      disabled={!canonical}
      aria-pressed={following}
      // The server cannot know the device's list: the state is right once the page runs.
      data-ready={ready ? '' : undefined}
      data-testid="follow-button"
      data-follow-kind={kind}
      data-follow-id={id}
      data-following={following ? '' : undefined}
      className={className}
    >
      {t(following ? 'follow.button.following' : 'follow.button.follow')}
    </Button>
  );
}
