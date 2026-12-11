'use client';

// What the parts of the map route's sheet (rendered on the server, so mostly links) can ask the
// map shell to do: choose a place, find the visitor, open the place picker or the filters.

import { createContext, useContext } from 'react';
import type { SheetStop } from '@/components/ui/Sheet';
import type { AnyPlaceTier } from '@/lib/i18n';
import type { BBox } from '@/lib/map/config';
import type { HomeView } from '@/lib/map/home-view';
import type { Metric } from '@/lib/map/metric';

export interface PlaceChoice {
  placeId: string;
  tier?: AnyPlaceTier;
  /** For the header while the place's page is on its way. */
  nameBn?: string;
  nameEn?: string;
  bbox?: BBox | null;
}

/** What "near me" found, for the card on the sheet of the place it chose. */
export interface NearMeFound {
  /** The place it chose (an upazila, or a district when no upazila outline held the point). */
  placeId: string;
  /**
   * The union or pourashava the visitor seems to be in, when one was found. `sure`: the live map
   * took it by its crossing rules with the accuracy circle inside (its notice said "now").
   */
  union: { placeId: string; tier: AnyPlaceTier; nameBn: string; nameEn: string; sure?: boolean } | null;
  /** No outline held the point: the nearest place was taken. */
  approximate: boolean;
}

export interface HomeActions {
  view: HomeView;
  /** The shading's metric as the visitor last chose it (switches at once, without a server round trip). */
  metric: Metric;
  /** `fly: false`: select without moving the camera (the live map keeps it on the visitor). */
  selectPlace(choice: PlaceChoice, options?: { stop?: SheetStop; fly?: boolean }): void;
  nearMe(): void;
  locating: boolean;
  openPicker(): void;
  openFilters(): void;
  nearMeFound: NearMeFound | null;
}

export const HomeContext = createContext<HomeActions | null>(null);

export function useHome(): HomeActions {
  const home = useContext(HomeContext);
  if (!home) throw new Error('useHome() outside the map shell');
  return home;
}
