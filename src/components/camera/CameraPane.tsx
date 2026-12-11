'use client';

// PLACEHOLDER — the camera view is the camera session's (X2, docs/DESIGN.md "Camera view"). The
// three-pane shell (src/components/shell/Panes.tsx) loads this file on demand with these props;
// X2 replaces this file set (src/components/camera) and keeps the props, or says so in its handoff.
// Until then the pane says the camera view is coming and offers today's list (the map's sheet at
// its half stop). It never asks for the camera.

import { Camera, List } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';

export interface CameraPaneProps {
  /** The pane is the one showing: a camera must run only while this is true (DESIGN "The three panes"). */
  active: boolean;
  /** Back to the map with the sheet's list of works open. */
  onList: () => void;
}

export function CameraPane({ active, onList }: CameraPaneProps) {
  const { t } = useI18n();
  return (
    <div className="dm-pane-scroll flex items-center justify-center px-4" data-testid="camera-pane" data-active={active || undefined}>
      <div className="flex max-w-[24rem] flex-col items-center gap-3 rounded-card border border-line bg-surface px-6 py-8 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Camera aria-hidden className="size-7" />
        </span>
        <h2 className="text-title font-semibold text-fg">{t('story.camera.coming.title')}</h2>
        <p className="text-body text-muted">{t('story.camera.coming.body')}</p>
        <Button onClick={onList} icon={<List aria-hidden className="size-5" />} className="mt-2 px-5" data-testid="camera-list">
          {t('story.camera.coming.list')}
        </Button>
      </div>
    </div>
  );
}
