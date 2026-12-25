// The map route (docs/SPEC.md §1–2): the map of DeshMap's data, and in the sheet the feed of the
// place chosen — the whole country until one is. What is chosen and how it is filtered is in the
// address (src/lib/map/home-url.ts), so the server renders the sheet and a link shows the same view.

import { GalleryVerticalEnd } from 'lucide-react';
import type { Metadata } from 'next';
import { CountryBody, CountryHeader, PlaceBody, PlaceHeader, WorkBody, WorkHeader, type NowNumbers, type SheetPlace } from '@/components/shell/HomeSheet';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { MapAttribution } from '@/components/map/MapAttribution';
import { NowFirst } from '@/components/now/NowFirst';
import { latestPosts, MapSheetPosts } from '@/components/posts/MapSheetPosts';
import { MyPageLink } from '@/components/posts/MyPageLink';
import { HomeShell } from '@/components/shell/HomeShell';
import { PaneRail } from '@/components/shell/PaneRail';
import { paneHref, paneOf } from '@/components/shell/panes';
import { workHeadline } from '@/components/work/WorkCard';
import { hereOf, startPlaceOf } from '@/lib/auth/area';
import { signupLive } from '@/lib/auth/send';
import { currentAccount } from '@/lib/auth/session';
import { getPlace, getPlaceAncestors, getPlaceFeed, getWork, type PlaceDetail } from '@/lib/data';
import { aboutSource, getAboutForWork } from '@/lib/data/about';
import { getNowPage } from '@/lib/data/now';
import { nowPosts } from '@/lib/data/now-posts';
import { placeName } from '@/lib/i18n';
import { getT, getThemeChoice } from '@/lib/i18n/server';
import { placePath, workPath } from '@/lib/ids';
import { basemapTileUrl } from '@/lib/map/config';
import { geometryBBox, unionBBox } from '@/lib/map/geometry';
import { emptyFeed, withMapTotals } from '@/lib/map/home-feed';
import { homeHref, parseHomeParams, type HomeState } from '@/lib/map/home-url';
import type { HomePlace, HomeView } from '@/lib/map/home-view';
import type { Signup } from '@/lib/map/last-place';
import { mapDataVersion, mapLegend, placeNow } from '@/lib/map/server/data';
import { chipText } from '@/lib/map/server/tiles';
import { defaultReach, nowUrl, reachOptions, type NowFirstData } from '@/lib/now/client';
import { postsLive } from '@/lib/posts/live';
import { drawnFor } from '@/lib/posts/mark';
import { myPage } from '@/lib/posts/notices';
import { photoLimits } from '@/lib/posts/settings';
import type { PageRef, PostPage } from '@/lib/posts/types';
import { netPagesFeed, netSignup } from '@/lib/switches';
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
  const params = await searchParams;
  const state = parseHomeParams(params);
  const { lang, t } = await getT();
  const themeChoice = await getThemeChoice();
  const { filters } = state;
  const chosen = Boolean(filters.stages?.length);

  const [place, work] = await Promise.all([currentPlace(state), state.work ? getWork(state.work) : Promise.resolve(null)]);
  const placeId = place?.placeId ?? 'BD';
  // Network step 3 (C26): the page whose latest posts stand in the sheet. The country's has none.
  const postsOf: (PageRef & { href: string }) | null = work
    ? { kind: 'work', id: work.recordId, href: workPath(work.recordId) }
    : place
      ? { kind: 'place', id: placeId, href: placePath(place) }
      : null;
  const [feed, now, legend, version, ancestors, aboutShown, posts, me] = await Promise.all([
    work ? Promise.resolve(null) : getPlaceFeed(placeId, { filters }),
    placeNow(placeId, filters),
    mapLegend(filters),
    mapDataVersion(),
    place ? getPlaceAncestors(place.placeId) : Promise.resolve([]),
    aboutSource().then((source) => (source.kind === 'none' ? null : t('loc.about.legend'))),
    latestPosts(postsOf, { lang, t }),
    myPage(),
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
    about: aboutShown,
    chip,
  };

  const keep = { filters, metric: state.metric };
  const countryHref = homeHref(keep);
  const sheetPosts = postsOf && posts.length > 0 ? <MapSheetPosts page={postsOf} posts={posts} lang={lang} t={t} /> : null;
  // A signed-in member's way to "My page" (C27): server HTML, like the posts above it.
  const myPageLink = (words: boolean) => me && <MyPageLink t={t} news={me.news} words={words} />;
  let header: React.ReactNode;
  let body: React.ReactNode;

  if (work) {
    const backHref = homeHref({ ...keep, place: place?.placeId ?? null });
    const backLabel = place ? t('map.work.back', { place: placeName(place, lang, 'in') }) : t('map.work.backCountry');
    header = <WorkHeader lang={lang} t={t} backHref={backHref} backLabel={backLabel} />;
    const about = work.bestPrecision <= 2 ? [] : await getAboutForWork(work.workId);
    body = <WorkBody lang={lang} t={t} card={work.card} about={about} posts={sheetPosts} me={myPageLink(false)} />;
  } else if (place) {
    const parent = ancestors[ancestors.length - 1] ?? null;
    const sheetPlace: SheetPlace = { placeId: place.placeId, tier: place.tier, nameBn: place.nameBn, nameEn: place.nameEn, slug: place.slug, parent };
    const parentHref = parent ? homeHref({ ...keep, place: parent.placeId }) : undefined;
    header = <PlaceHeader lang={lang} t={t} place={sheetPlace} now={numbers} chosen={chosen} closeHref={countryHref} parentHref={parentHref} />;
    body = (
      <PlaceBody
        lang={lang}
        t={t}
        place={sheetPlace}
        feed={withMapTotals(feed ?? emptyFeed(placeId, filters), numbers.byStage)}
        now={numbers}
        chosen={chosen}
        posts={sheetPosts}
        me={myPageLink(false)}
      />
    );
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
        me={myPageLink(true)}
      />
    );
  }

  // The rail of the three panes (stories ← map → camera): plain links in the HTML, taken over by
  // src/components/shell/Panes.tsx once its code is here. The map's own choices stay in each address.
  const here = homeHref({ ...keep, place: place?.placeId ?? null, work: work?.recordId ?? null });
  // Network step 1: with the switch on, the first pane is the feed (ফিড / Feed); off, nothing changes.
  const network = netPagesFeed();
  const pane = paneOf(new URLSearchParams(typeof params.pane === 'string' ? { pane: params.pane } : {}));
  const rail = (
    <PaneRail
      hrefs={{ stories: paneHref(here, 'stories'), map: here, camera: paneHref(here, 'camera') }}
      labels={{ rail: t('story.rail.label'), stories: network ? t('now.rail') : t('story.rail.stories'), map: t('story.rail.map'), camera: t('story.rail.camera') }}
      current={network ? pane : undefined}
    />
  );

  // Network step 2 (sign-up, PLAN §2 l): with its switch on, a signed-in member opens a bare
  // address on their area (B16). Only the place goes to the browser, which opens it once per visit
  // as it opens the device's last place, so an address naming a place wins and "Whole country"
  // stays. Off, the session cookie is not even read here.
  let signup: Signup | undefined;
  if (netSignup()) {
    const account = await currentAccount();
    const bare = params.place === undefined && params.work === undefined;
    // A blocked account opens like a visitor's screen without the Join button (review of C3): no
    // area of its own, and nothing to join. Join only when a way is set up (decision q).
    const member = account && !account.blocked ? account : null;
    signup = {
      join: !account && signupLive(),
      start: member && bare ? await startPlaceOf(member.accountId) : null,
    };
    // "Keep my area where I am" (B31): its sender is loaded only while the member has it on.
    if (member && (await hereOf(member.accountId)).on) signup.here = true;
    // People's posts (step 3) stand on sign-up. A blocked member is a member here, as on every page of the
    // record: what they try is refused with the reason, and no Join sheet opens for them.
    if (postsLive()) {
      const near: PostPage[] = [];
      if (work) near.push({ kind: 'work', id: work.recordId, name: workHeadline(work.card, lang) });
      if (place) near.push({ kind: 'place', id: placeId, name: placeName(place, lang) });
      signup.posts = { member: drawnFor(account), near, label: t('compose.post.button'), lead: t('compose.lead.post'), limits: photoLimits() };
    }
    if (me) signup.me = me;
  }

  // The feed opened by its address (C5, SPEC A14, A25): its first page is in this HTML, the same
  // answer /api/now gives NowView for the place at its default reach, and NowView takes it as its
  // own (`first`) instead of asking again. Only on that address: the map's own visits pay nothing.
  let feedFirst: React.ReactNode = null;
  let nowFirst: NowFirstData | undefined;
  if (network && pane === 'stories') {
    const options = reachOptions(place?.tier ?? null);
    const reach = defaultReach(options);
    const page = await getNowPage(placeId, { reach, posts: await nowPosts() });
    if (page) {
      nowFirst = { url: nowUrl({ place: placeId, reach }), page };
      feedFirst = <NowFirst lang={lang} t={t} page={page} reach={reach} options={options} place={homePlace} mapHref={here} join={signup?.join} posts={!!signup?.posts} me={signup?.me} />;
    }
  }

  // On a wide screen there is no rail: the sheet carries the way to the feed, a link that Panes takes
  // over as the rail's tab (it opens the feed's dialog in place).
  const sheetHeader = network ? (
    <div className="relative">
      {header}
      <a
        href={paneHref(here, 'stories')}
        data-pane="stories"
        data-pane-link=""
        // Button.tsx's outline look, written out: its `inline-flex` would fight `hidden` here.
        className="pressable tap absolute top-0 right-4 hidden items-center gap-2 rounded-full border border-line bg-surface px-4 text-small font-medium text-fg no-underline select-none hover:bg-surface-2 lg:inline-flex [&>svg]:shrink-0"
        data-testid="sheet-feed-link"
      >
        <GalleryVerticalEnd aria-hidden className="size-4" />
        {t('now.rail')}
      </a>
    </div>
  ) : (
    header
  );

  // The live map's words come with this page only (docs/ARCHITECTURE.md "i18n"): in the HTML, not in
  // the map route's JavaScript budget.
  return (
    <ClientMessages namespaces={['live', 'capture']}>
      <HomeShell
        tiles={basemapTileUrl()}
        fonts={mapFontFamilies}
        view={view}
        sheetHeader={sheetHeader}
        rail={rail}
        attribution={<MapAttribution lang={lang} t={t} />}
        network={network}
        feedFirst={feedFirst}
        nowFirst={nowFirst}
        signup={signup}
      >
        {body}
      </HomeShell>
    </ClientMessages>
  );
}
