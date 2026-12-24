import { LocatorMap } from '@/components/charts/LocatorMap';
import { FollowButton } from '@/components/follow/FollowButton';
import { NextFact, PageHeader } from '@/components/page/PageHeader';
import { ShareButton } from '@/components/share/ShareButton';
import { PlaceBreadcrumb } from '@/components/ui/PlaceBreadcrumb';
import type { PlaceDetail, PlaceRef } from '@/lib/data';
import type { ShapeSet } from '@/lib/data/profiles';
import { formatCount } from '@/lib/format';
import { placeCrumbName, placeName, placeShortName, placeTierLabel } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { placePath } from '@/lib/ids';
import { netPagesFeed } from '@/lib/switches';

export interface PlaceHeaderProps {
  place: PlaceDetail;
  /** Ancestors from the top down, Bangladesh first, without the place. */
  trail: PlaceRef[];
  parent: PlaceRef | null;
  /** The parent's children, for the key map; null for the country. */
  siblings: ShapeSet | null;
}

/**
 * Where the place is: the trail of places above it, its name, what kind of place it is and in
 * what, its population, a key map of its parent with it filled in, and follow / share. With the
 * network switch on, the name, facts, follow and share are the shared PageHeader.
 */
export async function PlaceHeader({ place, trail, parent, siblings }: PlaceHeaderProps) {
  const { lang, t } = await getT();
  const title = placeName(place, lang);
  // The country opens a short trail (a division's or a district's); a long one wraps on a phone without it.
  const crumbs = trail.filter((p) => p.tier !== 'national').length <= 1 ? trail : trail.filter((p) => p.tier !== 'national');
  const subtitle =
    place.tier === 'national'
      ? t('place.subtitle.national')
      : parent && parent.tier !== 'national'
        ? t('place.subtitle.in', { parent: placeName(parent, lang, 'of'), tier: placeTierLabel(place.tier, lang) })
        : placeTierLabel(place.tier, lang);
  const population = place.population !== null && place.population > 0 ? t('place.population', { n: formatCount(place.population, lang) }) : null;
  const breadcrumb = crumbs.length > 0 && (
    <PlaceBreadcrumb
      label={t('common.place.trail')}
      places={[...crumbs.map((p) => ({ name: placeCrumbName(p, lang), href: placePath(p) })), { name: placeShortName(place, lang) }]}
    />
  );
  const locator = siblings && <LocatorMap shapes={siblings} placeId={place.placeId} label={t('place.locator.label', { place: title })} className="w-20 flex-none sm:w-24" />;
  if (netPagesFeed()) {
    return (
      <div className="flex flex-col gap-3" data-testid="place-header">
        {breadcrumb}
        <PageHeader
          kind="place"
          id={place.placeId}
          name={title}
          aside={locator}
          facts={
            <>
              {subtitle}
              {population && <NextFact>{population}</NextFact>}
            </>
          }
        />
      </div>
    );
  }
  return (
    <header className="flex flex-col gap-3" data-testid="place-header">
      {breadcrumb}
      <div className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-page font-bold text-fg">{title}</h1>
          <p className="text-small text-muted">{subtitle}</p>
          {population && <p className="text-small text-muted">{population}</p>}
        </div>
        {locator}
      </div>
      <div className="flex flex-wrap gap-3">
        <FollowButton kind="place" id={place.placeId} />
        <ShareButton kind="place" id={place.placeId} title={title} />
      </div>
    </header>
  );
}
