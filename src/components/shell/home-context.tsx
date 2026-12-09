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

export interface NearUnion {
  /** The upazila "near me" chose; the hint shows only on its sheet. */
  upazilaId: string;
  placeId: string;
  tier: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
}

export interface HomeActions {
  view: HomeView;
  /** The shading's metric as the visitor last chose it (switches at once, without a server round trip). */
  metric: Metric;
  selectPlace(choice: PlaceChoice, options?: { stop?: SheetStop }): void;
  nearMe(): void;
  locating: boolean;
  openPicker(): void;
  openFilters(): void;
  nearUnion: NearUnion | null;
}

export const HomeContext = createContext<HomeActions | null>(null);

export function useHome(): HomeActions {
  const home = useContext(HomeContext);
  if (!home) throw new Error('useHome() outside the map shell');
  return home;
}
