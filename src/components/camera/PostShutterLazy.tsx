'use client';

// The camera view's part of people's posts (PostShutter.tsx), which is code of its own: the pane asks for
// it when it is first shown while posts are on.

import type { ReactNode, RefObject } from 'react';
import type { SensorTrouble } from '@/components/live/sensors';
import { LazyPart, partCode } from '@/components/posts/LazyPart';
import type { TimedPosition } from '@/components/posts/photo-fix';
import type { Signup } from '@/lib/map/last-place';

type Posts = NonNullable<Signup['posts']>;

export interface PostShutterProps {
  posts: Posts;
  /** The live picture is there. */
  on: boolean;
  video: RefObject<HTMLVideoElement | null>;
  /** The newest one, its time by the phone's clock. */
  position: TimedPosition | null;
  /** The phone gives no position. */
  trouble: SensorTrouble | null;
  /** What the shutter is called, and why it will be asked which work it is. */
  label: string;
  hint: string | null;
  /** On its two sides. */
  before: ReactNode;
  after: ReactNode;
  /** A sheet is open over the camera: the camera and the position are off until it closes. */
  onHold: (held: boolean) => void;
  /** The phone is asked for its position again. */
  onAgain: () => void;
}
export interface CameraReturnProps {
  posts: Posts;
  /** Back from Facebook, signed in: on with the camera. */
  onJoined: () => void;
}

const shutter = partCode<PostShutterProps>(() => import('./PostShutter').then((m) => m.PostShutter));
const back = partCode<CameraReturnProps>(() => import('./PostShutter').then((m) => m.CameraReturn));

export function PostShutterLazy(props: PostShutterProps) {
  return (
    <LazyPart code={shutter} name="shot" work={props} className="flex flex-col gap-2 rounded-card bg-surface p-3 has-[[data-shot-outline]]:bg-transparent has-[[data-shot-outline]]:p-0">
      <div className="flex items-center justify-between" data-shot-outline>
        {props.before}
        <span className="size-16 rounded-full border-4 border-white/60 bg-black/50" />
        {props.after}
      </div>
    </LazyPart>
  );
}

export function CameraReturnLazy(props: CameraReturnProps) {
  return (
    <LazyPart code={back} name="shot-back" work={props}>
      {null}
    </LazyPart>
  );
}
