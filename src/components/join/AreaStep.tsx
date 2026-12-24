'use client';

// The area step (B6, B15; card C7): only a new account sees it, right after the name. The place the
// map shows is offered first, as one tap (HomeShell keeps it in `deshmap.lastPlace` on every
// change, so on the feed it is the view's place and elsewhere the last one the map showed); any
// district, upazila, union, city or pourashava can be searched instead, with the search overlay's
// own requests (useInstantSearch, GET /api/search). It can be skipped: a member with no area keeps
// today's opening of the map. Choosing sends the place to POST /api/auth/area, which also follows
// it; nothing here reads the phone's position.

import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { searchable, useInstantSearch } from '@/components/search/useInstantSearch';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { placeName } from '@/lib/i18n';
import { readLastPlace } from '@/lib/map/last-place';
import { areaLine, areaResults, offeredPlace, type AreaChoice } from './area-client';
import { ErrorLine, Field } from './parts';

const PLACE_BUTTON =
  'pressable tap flex min-h-12 w-full items-center gap-3 rounded-card border px-4 py-2.5 text-left text-fg disabled:pointer-events-none disabled:opacity-60';

export function AreaStep({
  busy,
  error,
  onChoose,
  onSkip,
}: {
  busy: boolean;
  error: string | null;
  onChoose: (place: AreaChoice) => void;
  onSkip: () => void;
}) {
  const { t, lang } = useI18n();
  // The sheet renders only in the browser (ssr: false), so storage is read once, at once.
  const [offered] = useState(() => offeredPlace(readLastPlace()));
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const { state, retry } = useInstantSearch(query, true);
  const searching = searchable(query);
  const results = searching && state.status !== 'idle' ? areaResults(state.data) : [];

  const choose = (place: AreaChoice) => {
    setChosen(place.placeId);
    onChoose(place);
  };

  return (
    <div className="flex flex-col gap-4" data-testid="join-area">
      <p className="text-body text-muted">{t('join.area.helper')}</p>

      {offered && !searching && (
        <button
          type="button"
          data-testid="join-area-offered"
          data-place-id={offered.placeId}
          aria-busy={busy && chosen === offered.placeId}
          disabled={busy}
          // The one-tap answer has the focus; with no place to offer, the search field has it.
          autoFocus
          onClick={() => choose(offered)}
          className={cn(PLACE_BUTTON, 'border-accent bg-accent-soft hover:brightness-[0.97]')}
        >
          <MapPin aria-hidden className="size-5 flex-none text-accent" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-body font-semibold break-words">{placeName(offered, lang)}</span>
            <span className="text-small text-muted">{t('join.area.offered')}</span>
          </span>
        </button>
      )}

      <form
        role="search"
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          // Enter takes the first match, as a phone's "search" key would be expected to.
          if (results[0] && !busy) choose(results[0]);
        }}
      >
        <Field
          id="join-area-search"
          data-testid="join-area-search"
          type="search"
          label={t(offered ? 'join.area.search.label' : 'join.area.search.first')}
          hint={t('join.area.search.hint')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          // The browser's own clear button is off the design, as in SearchOverlay.
          className="[&::-webkit-search-cancel-button]:hidden"
          autoFocus={!offered}
        />
        {/* Seam for card C8 part b: WhereIAm.tsx ("Where I am now", contrib.position.whereNow) goes beside the search. */}
      </form>

      {searching && (
        <div aria-live="polite" className="flex flex-col gap-2">
          {results.length > 0 && (
            <ul className="flex flex-col gap-2" aria-label={t('join.area.results')} data-testid="join-area-results">
              {results.map((place) => {
                const line = areaLine(place, lang);
                return (
                  <li key={place.placeId}>
                    <button
                      type="button"
                      data-testid="join-area-result"
                      data-place-id={place.placeId}
                      data-tier={place.tier}
                      aria-busy={busy && chosen === place.placeId}
                      disabled={busy}
                      onClick={() => choose(place)}
                      className={cn(PLACE_BUTTON, 'border-line bg-surface hover:bg-surface-2')}
                    >
                      <MapPin aria-hidden className="size-5 flex-none text-muted" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-body font-medium break-words">{placeName(place, lang)}</span>
                        {line && <span className="text-small text-muted">{line}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {state.status === 'loading' && results.length === 0 && <p className="text-small text-muted">{t('join.area.searching')}</p>}
          {state.status === 'done' && results.length === 0 && (
            <p className="text-small text-muted" data-testid="join-area-none">
              {t('join.area.none')}
            </p>
          )}
          {state.status === 'error' && results.length === 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-small text-fg">{t(state.offline ? 'join.offline' : 'join.area.search.failed')}</p>
              <Button variant="outline" onClick={retry} disabled={state.offline}>
                {t('join.area.search.again')}
              </Button>
            </div>
          )}
        </div>
      )}

      <ErrorLine text={error} />
      {/* Seam for card C9 part b: HereToggle.tsx ("Keep my area where I am", contrib.position.keepHere) goes here, under the choice. */}

      <div className="flex flex-col gap-1.5">
        <Button variant="ghost" className="w-full" disabled={busy} onClick={onSkip} data-testid="join-area-skip">
          {t('join.area.skip')}
        </Button>
        <p className="text-center text-small text-muted">{t('join.area.later')}</p>
      </div>
    </div>
  );
}
