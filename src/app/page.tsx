// The map route (docs/SPEC.md §1–2): the map of DeshMap's data, and in the sheet the feed of the
// place chosen — the whole country until one is. What is chosen and how it is filtered is in the
// address (src/lib/map/home-url.ts), so the server renders the sheet and a link shows the same view.

import type { Metadata } from 'next';
import { CountryBody, CountryHeader, PlaceBody, PlaceHeader, WorkBody, WorkHeader, type NowNumbers, type SheetPlace } from '@/components/shell/HomeSheet';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { MapAttribution } from '@/components/map/MapAttribution';
import { HomeShell } from '@/components/shell/HomeShell';
import { PaneRail } from '@/components/shell/PaneRail';
import { paneHref } from '@/components/shell/panes';
import { getPlace, getPlaceAncestors, getPlaceFeed, getWork, type PlaceDetail } from '@/lib/data';
import { placeName } from '@/lib/i18n';
import { getT, getThemeChoice } from '@/lib/i18n/server';
import { basemapTileUrl } from '@/lib/map/config';
import { geometryBBox, unionBBox } from '@/lib/map/geometry';
import { emptyFeed, withMapTotals } from '@/lib/map/home-feed';
import { homeHref, parseHomeParams, type HomeState } from '@/lib/map/home-url';
import type { HomePlace, HomeView } from '@/lib/map/home-view';
import { mapDataVersion, mapLegend, placeNow } from '@/lib/map/server/data';
import { chipText } from '@/lib/map/server/tiles';
import { netPagesFeed } from '@/lib/switches';
import { mapFontFamilies } from './fonts';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The place an address names, as it stands today: a place that is no longer current means its successor. */
async function currentPlace(state: HomeState): Promise<PlaceDetail | null> {
  if (!state.place) return null;
  let place = await getPlace(state.place);
  if (place && place.status !== 'current' && place.successorId) place = await getPlace(place.successorId);
  if (!place || place.status !== 'current' || place.tier === 'national') return null;
  return place;
}

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const state = parseHomeParams(await searchParams);
  const place = await currentPlace(state);
  if (!place) return {};
  const { lang } = await getT();
  return { title: placeName(place, lang) };
}

export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const state = parseHomeParams(await searchParams);
  const { lang, t } = await getT();
  const themeChoice = await getThemeChoice();
  const { filters } = state;
  const chosen = Boolean(filters.stages?.length);

  const [place, work] = await Promise.all([currentPlace(state), state.work ? getWork(state.work) : Promise.resolve(null)]);
  const placeId = place?.placeId ?? 'BD';
  const [feed, now, legend, version, ancestors] = await Promise.all([
    work ? Promise.resolve(null) : getPlaceFeed(placeId, { filters }),
    placeNow(placeId, filters),
    mapLegend(filters),
    mapDataVersion(),
    place ? getPlaceAncestors(place.placeId) : Promise.resolve([]),
  ]);
  const numbers: NowNumbers = now ?? { n: 0, taka: null, perPerson: null, byStage: [] };

  const homePlace: HomePlace | null = place
    ? { placeId: place.placeId, tier: place.tier, nameBn: place.nameBn, nameEn: place.nameEn, bbox: place.bbox, centre: place.centre }
    : null;
  const workBox = work ? unionBBox(work.places.filter((p) => p.precision <= 2).map((p) => geometryBBox(p.geometry))) : null;
  const chip =
    place?.centre && now
      ? {
          placeId: place.placeId,
          lngLat: place.centre,
          works: chipText('works', now.n, lang),
          taka: chipText('taka', now.taka, lang),
          per_person: chipText('per_person', now.perPerson, lang),
        }
      : null;
  const view: HomeView = {
    kind: work ? 'work' : place ? 'place' : 'country',
    place: homePlace,
    work: work ? { recordId: work.recordId, bbox: workBox } : null,
    filters,
    metric: state.metric,
    legend,
    version,
    chip,
  };

  const keep = { filters, metric: state.metric };
  const countryHref = homeHref(keep);
  let header: React.ReactNode;
  let body: React.ReactNode;

  if (work) {
    const backHref = homeHref({ ...keep, place: place?.placeId ?? null });
    const backLabel = place ? t('map.work.back', { place: placeName(place, lang, 'in') }) : t('map.work.backCountry');
    header = <WorkHeader lang={lang} t={t} backHref={backHref} backLabel={backLabel} />;
    body = <WorkBody lang={lang} t={t} card={work.card} />;
  } else if (place) {
    const parent = ancestors[ancestors.length - 1] ?? null;
    const sheetPlace: SheetPlace = { placeId: place.placeId, tier: place.tier, nameBn: place.nameBn, nameEn: place.nameEn, slug: place.slug, parent };
    const parentHref = parent ? homeHref({ ...keep, place: parent.placeId }) : undefined;
    header = <PlaceHeader lang={lang} t={t} place={sheetPlace} now={numbers} chosen={chosen} closeHref={countryHref} parentHref={parentHref} />;
    body = <PlaceBody lang={lang} t={t} place={sheetPlace} feed={withMapTotals(feed ?? emptyFeed(placeId, filters), numbers.byStage)} now={numbers} chosen={chosen} />;
  } else {
    const notice = state.place ? t('map.place.notFound') : state.work ? t('map.work.notFound') : null;
    header = <CountryHeader lang={lang} t={t} />;
    body = (
      <CountryBody
        lang={lang}
        t={t}
        feed={withMapTotals(feed ?? emptyFeed('BD', filters), numbers.byStage)}
        now={numbers}
        chosen={chosen}
        notice={notice}
        themeChoice={themeChoice}
      />
    );
  }

  // The rail of the three panes (stories ← map → camera): plain links in the HTML, taken over by
  // src/components/shell/Panes.tsx once its code is here. The map's own choices stay in each address.
  const here = homeHref({ ...keep, place: place?.placeId ?? null, work: work?.recordId ?? null });
  // Network step 1: with the switch on, the first pane is the feed (ফিড / Feed); off, nothing changes.
  const network = netPagesFeed();
  const rail = (
    <PaneRail
      hrefs={{ stories: paneHref(here, 'stories'), map: here, camera: paneHref(here, 'camera') }}
      labels={{ rail: t('story.rail.label'), stories: network ? t('now.rail') : t('story.rail.stories'), map: t('story.rail.map'), camera: t('story.rail.camera') }}
    />
  );

  // The live map's words come with this page only (docs/ARCHITECTURE.md "i18n"): in the HTML, not in
  // the map route's JavaScript budget.
  return (
    <ClientMessages namespaces={['live', 'capture']}>
      <HomeShell tiles={basemapTileUrl()} fonts={mapFontFamilies} view={view} sheetHeader={header} rail={rail} attribution={<MapAttribution lang={lang} t={t} />} network={network}>
        {body}
      </HomeShell>
    </ClientMessages>
  );
}
