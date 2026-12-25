'use client';

// The camera of the post sheet (PostCamera.tsx), which is code of its own: fetched when a finger comes
// down on "Add a photo".

import { Skeleton } from '@/components/ui/Skeleton';
import type { PhotoLimits } from '@/lib/posts/types';
import { LazyPart, partCode } from './LazyPart';
import type { DraftPhoto, PostDraft } from './post-draft';

export interface PostCameraProps {
  /** Each photo goes into it, with the position and the time of its own moment. */
  draft: PostDraft;
  /** Those that are in it. */
  photos: readonly DraftPhoto[];
  /** The owner's settings, from the server. */
  limits: PhotoLimits;
  /** The post is on its way, or nobody is signed in: everything goes off, and the card closes. */
  off: boolean;
  /** Asks again who is signed in, before anything comes on again in a tab that was hidden: false when nobody is. */
  stillIn: () => Promise<boolean>;
  /** The camera is off, its history entry is gone, and the card can go. */
  onClose: () => void;
}

const camera = partCode<PostCameraProps>(() => import('./PostCamera').then((m) => m.PostCamera));

export const preloadPostCamera = camera.preload;

export function PostCameraLazy(props: PostCameraProps) {
  return (
    <LazyPart code={camera} name="cam" work={props} className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3">
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-10/12" />
      <Skeleton className="h-4 w-9/12" />
      <Skeleton className="h-11 w-full rounded-full" />
    </LazyPart>
  );
}
