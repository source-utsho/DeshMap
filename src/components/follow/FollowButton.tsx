'use client';

// SLOT — owner: the follow/offline session (dev port 3247). The props are final; replace the body.
// TODO(follow): store follows on the device for visitors (and in the account when signed in), show
// "following" state, offer Web Push. This stub says the feature is coming.

import { Bell } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

export type FollowKind = 'place' | 'work' | 'firm';

export interface FollowButtonProps {
  kind: FollowKind;
  /** place id ("U-166"), the work's record id ("T-1048576"), or the firm id. */
  id: string;
  className?: string;
}

export function FollowButton({ kind, id, className }: FollowButtonProps) {
  const { t } = useI18n();
  const toast = useToast();
  return (
    <Button
      variant="soft"
      icon={<Bell aria-hidden className="size-5" />}
      onClick={() => toast(t('follow.soon'))}
      data-testid="follow-button"
      data-follow-kind={kind}
      data-follow-id={id}
      className={className}
    >
      {t('follow.button.follow')}
    </Button>
  );
}
