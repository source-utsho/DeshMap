'use client';

// The sheet in which a member blurs parts of a photo of their own (docs/specs/network-3-posts, C17): its
// frame, at once (PhotoDialog.tsx), and in it the editor (BlurEditor.tsx), which is code of its own.

import { useState } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import type { BlurRect } from '@/lib/posts/blur-cells';
import type { BlurProblem } from './blur-photo';
import { LazyPart, partCode } from './LazyPart';
import { PhotoDialog, useFrame } from './PhotoDialog';

/** The photo, and what becomes of the marks. */
export type BlurWork =
  /** On the phone alone: the answer is a new picture, and the clear one never leaves it. `unheard`: but for an upload that got no answer. */
  | { mode: 'phone'; picture: Blob; unheard?: boolean; onDone: (blurred: Blob) => void }
  /** On the phone, and at the server since a first try to post: the answer is both, the new picture and the marks, in fractions of the photo. They stay on screen until this one answers null: blurred. */
  | { mode: 'sent'; picture: Blob; onDone: (blurred: Blob, marks: readonly BlurRect[]) => Promise<BlurProblem | null> }
  /** In a post, by its address: the answer is the marks, as above. */
  | { mode: 'server'; picture: string; onDone: (marks: readonly BlurRect[]) => Promise<BlurProblem | null> };

export type BlurEditorProps = BlurWork & {
  title: string;
  /** The photo is not there any more: the sheet closes. */
  leave?: boolean;
  /** The sheet is closed and its history entry is gone. */
  onClose: () => void;
};

/** What the editor gets from the frame. */
export type BlurPartProps = BlurWork & {
  close: () => void;
  /** Something is under way whose answer belongs in the sheet: X, Escape and the backdrop wait for it. */
  hold: (on: boolean) => void;
};

const editor = partCode<BlurPartProps>(() => import('./BlurEditor').then((m) => m.BlurEditor));

export const preloadBlurEditor = editor.preload;

export function BlurEditorLazy({ title, leave, onClose, ...work }: BlurEditorProps) {
  const [held, hold] = useState(false);
  return (
    <PhotoDialog name="blur" title={title} held={held} leave={leave} onClose={onClose} data-mode={work.mode}>
      <Inside {...work} hold={hold} />
    </PhotoDialog>
  );
}

function Inside(work: BlurWork & Pick<BlurPartProps, 'hold'>) {
  const { close, toTitle } = useFrame();
  return (
    <LazyPart
      code={editor}
      name="blur"
      work={{ ...work, close }}
      onArrived={toTitle}
      className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]"
    >
      <Skeleton className="min-h-0 w-full flex-1 rounded-2xl" />
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-11 w-full rounded-full" />
    </LazyPart>
  );
}
