import { Camera, Images, MapPin, MapPinCheck, MessageSquareReply, MessageSquareText } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ContributionKind } from '@/lib/contrib/rules';

/** The drawing for each kind of contribution, the same everywhere (entry, tabs, cards, queue). */
export const KIND_ICON_NODES: Record<ContributionKind, ReactNode> = {
  photos: <Camera aria-hidden className="size-6" />,
  pin: <MapPin aria-hidden className="size-6" />,
  report: <MessageSquareText aria-hidden className="size-6" />,
  confirm: <MapPinCheck aria-hidden className="size-6" />,
  open: <Images aria-hidden className="size-6" />,
  answer: <MessageSquareReply aria-hidden className="size-6" />,
};
