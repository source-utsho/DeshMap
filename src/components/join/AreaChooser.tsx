'use client';

// The area chooser (B6, B15; cards C7, C8 b, C11 c): the place the map shows offered first, as one
// tap (HomeShell keeps it in `deshmap.lastPlace` on every change), then a search of any district,
// upazila, union, city or pourashava with the search overlay's own requests (useInstantSearch,
// GET /api/search), and beside the search a slot for "Where I am now" (WhereIAm.tsx). The sheet's
// area step and the account page's area row both draw this one component: the same search, the
// same five tiers. It only draws and calls `onChoose`; the caller sends the place to
// POST /api/auth/area. Nothing here reads the phone's position: WhereIAm does, only when pressed.

import { ChevronRight, MapPin } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { searchable, useInstantSearch } from '@/components/search/useInstantSearch';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { placeName } from '@/lib/i18n';
import { readLastPlace } from '@/lib/map/last-place';
import { areaLine, areaResults, enterChoice, offeredPlace, PLACE_BUTTON, type AreaChoice } from './area-client';
import { Field } from './parts';

export interface AreaChooserProps {
  busy: boolean;
  onChoose: (place: AreaChoice) => void;
  /** "Where I am now", beside the search; hidden (kept, not dropped) while a search is typed. */
  whereIAm?: ReactNode;
  /** The one-tap answer or the search field takes the focus when the chooser appears. */
  autoFocus?: boolean;
}

export function AreaChooser({ busy, onChoose, whereIAm, autoFocus = true }: AreaChooserProps) {
  const { t, lang } = useI18n();
  // Drawn only in the browser (the sheet and the account row load it with ssr: false), so storage is read once, at once.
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
    <div className="flex flex-col gap-4">
      {offered && !searching && (
        // A thing to tap, with a verb and a chevron; the filled "chosen" look only once it is chosen (C18 item 3).
        <button
          type="button"
          data-testid="join-area-offered"
          data-place-id={offered.placeId}
          data-chosen={chosen === offered.placeId ? 'true' : 'false'}
          aria-busy={busy && chosen === offered.placeId}
          disabled={busy}
          // The one-tap answer has the focus; with no place to offer, the search field has it.
          autoFocus={autoFocus}
          onClick={() => choose(offered)}
          className={cn(
            PLACE_BUTTON,
            chosen === offered.placeId ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-surface-2',
          )}
        >
          <MapPin aria-hidden className="size-5 flex-none text-accent" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-body font-semibold break-words">{t('join.area.offered.choose', { place: placeName(offered, lang) })}</span>
            <span className="text-small text-muted">{t('join.area.offered')}</span>
          </span>
          <ChevronRight aria-hidden data-testid="join-area-offered-chevron" className="size-5 flex-none text-muted" />
        </button>
      )}

      <form
        role="search"
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          // Enter takes the first match, as a phone's "search" key would be expected to, but only of
          // the list that answers the text now in the box (C15 item 21).
          const first = enterChoice(state, results);
          if (first && !busy) choose(first);
        }}
      >
        <Field
          id="join-area-search"
          data-testid="join-area-search"
          type="search"
          // "Or search…" only while the offered place is there to be an "or" for (C17 m14).
          label={t(offered && !searching ? 'join.area.search.label' : 'join.area.search.first')}
          hint={t('join.area.search.hint')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          // The browser's own clear button is off the design, as in SearchOverlay.
          className="[&::-webkit-search-cancel-button]:hidden"
          autoFocus={autoFocus && !offered}
        />
        {whereIAm && <div hidden={searching}>{whereIAm}</div>}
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
    </div>
  );
}
