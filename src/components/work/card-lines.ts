import type { WorkCardData } from '@/lib/data/types';

/**
 * The official title under a card's plain headline, or null when it would only repeat it. The
 * headline is a type and a place ("কাপাসিয়া উপজেলায় মেরামতের কাজ"), so two works of one office in
 * one place read the same; the title says what is being repaired (review round 1, 9 Dec 2026).
 */
export function cardTitleLine(work: Pick<WorkCardData, 'title'>, headline: string): string | null {
  const title = work.title?.replace(/\s+/g, ' ').trim();
  if (!title) return null;
  if (title.toLocaleLowerCase() === headline.replace(/\s+/g, ' ').trim().toLocaleLowerCase()) return null;
  return title;
}

/**
 * Whether a card names its place. Inside a place's own feed a card placed exactly there would
 * repeat the feed's name (headline, place line, badge); the precision badge keeps the honesty.
 */
export function cardShowsPlace(work: Pick<WorkCardData, 'place'>, feedPlaceId?: string): boolean {
  return work.place !== null && work.place.placeId !== feedPlaceId;
}
