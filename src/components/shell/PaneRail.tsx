// The rail of the three panes (docs/DESIGN.md "The three panes"): stories · map · camera, at the
// foot of the screen on a phone (under the sheet's peek), hidden from 1024 px where there are no
// panes. Rendered on the server into the map route's HTML: plain links that work before any script
// (a full load of `/?pane=stories`), so the map route's first-load JavaScript pays nothing for it.
// Panes.tsx, loaded on demand, then takes the taps, the arrow keys and the sideways swipes over and
// marks the current pane (`aria-selected`, `tabindex`). No hooks: renders on either side.

import { Camera, GalleryVerticalEnd, Map as MapIcon } from 'lucide-react';
import type { Pane } from './panes';

export interface PaneRailProps {
  /** The address of each pane (the map's own choices kept: src/components/shell/panes.ts paneHref). */
  hrefs: Record<Pane, string>;
  labels: Record<Pane, string> & { rail: string };
  current?: Pane;
}

const ICONS = { stories: GalleryVerticalEnd, map: MapIcon, camera: Camera } as const;
const ORDER: readonly Pane[] = ['stories', 'map', 'camera'];

export function PaneRail({ hrefs, labels, current = 'map' }: PaneRailProps) {
  // A landmark (axe "region": the rail was outside every landmark) holding the tab list.
  return (
    <nav aria-label={labels.rail} className="dm-rail" data-testid="pane-rail" data-pane-rail="">
      <div role="tablist" aria-label={labels.rail} className="dm-rail-tabs">
        {ORDER.map((pane) => {
          const Icon = ICONS[pane];
          const on = pane === current;
          return (
            <a
              key={pane}
              id={`rail-tab-${pane}`}
              role="tab"
              href={hrefs[pane]}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              data-pane={pane}
              data-testid={`rail-${pane}`}
              className="dm-rail-tab"
            >
              <Icon aria-hidden className="size-5 flex-none" />
              <span>{labels[pane]}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
