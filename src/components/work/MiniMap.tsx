// The work page's small map (docs/SPEC.md §3, docs/DESIGN.md "The map"): where the work is, drawn
// the way the big map draws precision — a pin for an exact site, a line for a road, a shaded place
// with a dashed outline for "somewhere in this …", and no map at all when the place is not stated.
// Inline SVG made on the server (./minimap-data.ts): no map library, no tiles, a few KB of HTML.
// Pins and labels are HTML laid over the SVG, so they keep their size at any width. Server component.

import { MapPinOff } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/components/ui/cn';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import type { PlaceRef } from '@/lib/data/types';
import { stageVar } from '@/lib/design/tokens';
import { placeName, placeShortName, type Lang, type StageKey, type Translator, type WorkType } from '@/lib/i18n';
import { placePath } from '@/lib/ids';
import { MAP_BOX, type ProjectPlaceSource, type UnplacedReason } from './minimap';
import type { MiniMapDrawing } from './minimap-data';

export interface MiniMapProps {
  drawing: MiniMapDrawing | null;
  stage: StageKey;
  workType: WorkType;
  /** For "place not stated": the district of the office buying the work. */
  officeDistrict: PlaceRef | null;
  /** The place a citizen's approved pin came from (source = 'citizen'), for the caption. */
  citizenPin?: boolean;
  /** For "place not known": where the record itself says the work is, as written (writtenLocation). */
  writtenPlace?: string | null;
  /** Why a work is not placed, when DeshMap knows (unplacedReason): not read yet, or a project's wider area. */
  unplacedReason?: UnplacedReason | null;
  /** A development project's district as its record prints it (printedDistrict). */
  printedDistrict?: string | null;
  /** Where the shaded places come from, for a development project (projectPlaceSource). */
  placeSource?: ProjectPlaceSource | null;
  /**
   * A purchase (work.site_kind, docs/LOCATE.md method 2): it has no building site, so the caption
   * does not speak of an unpublished site or of a place DeshMap could not read (second check of L1:
   * "Place not known" stood above "This is a purchase; it has no building site").
   */
  purchase?: boolean;
  lang: Lang;
  t: Translator;
  className?: string;
}

const HALO = '0 0 2px var(--map-paper), 0 0 2px var(--map-paper), 0 0 3px var(--map-paper), 0 0 4px var(--map-paper)';

function caption(drawing: MiniMapDrawing, lang: Lang, t: Translator, citizenPin: boolean, placeSource: ProjectPlaceSource | null, purchase: boolean): string {
  const first = drawing.places[0] ?? drawing.frame;
  if (drawing.precision === 1) return t(citizenPin ? 'work.map.caption.pinCitizen' : 'work.map.caption.pin', { place: placeName(first, lang) });
  if (drawing.precision === 2) return t('work.map.caption.line', { place: placeName(first, lang) });
  // A development project's places are the district its record prints, or the places its title
  // names (review round 8): said as that, not as "the work is somewhere in …".
  if (placeSource === 'printed') return t('work.map.caption.project', { place: placeName(first, lang) });
  if (placeSource === 'title') {
    return drawing.places.length > 1
      ? t('work.map.caption.projectTitleMany', { n: drawing.places.length, places: drawing.places.map((p) => placeName(p, lang)).join(', ') })
      : t('work.map.caption.projectTitle', { place: placeName(first, lang, 'in') });
  }
  if (purchase) {
    return drawing.places.length > 1
      ? t('work.map.caption.purchaseMany', { n: drawing.places.length, places: drawing.places.map((p) => placeName(p, lang)).join(', ') })
      : t('work.map.caption.purchase', { place: placeName(first, lang, 'of') });
  }
  if (drawing.places.length > 1) {
    return t('work.map.caption.areaMany', { n: drawing.places.length, places: drawing.places.map((p) => placeName(p, lang)).join(lang === 'bn' ? ', ' : ', ') });
  }
  return t('work.map.caption.area', { place: placeName(first, lang, 'of') });
}

export function MiniMap({
  drawing,
  stage,
  workType,
  officeDistrict,
  citizenPin = false,
  writtenPlace = null,
  unplacedReason = null,
  printedDistrict = null,
  placeSource = null,
  purchase = false,
  lang,
  t,
  className,
}: MiniMapProps) {
  if (!drawing) {
    return (
      <div className={cn('rounded-card border border-dashed border-line bg-surface-2/60 p-4', className)} data-testid="minimap" data-precision={6}>
        <div className="flex items-start gap-3">
          <MapPinOff aria-hidden className="mt-0.5 size-5 flex-none text-muted" />
          <div className="min-w-0">
            <p className="text-body font-semibold text-fg">{t(purchase ? 'work.map.purchase.title' : 'work.map.unplaced.title')}</p>
            <p className="mt-0.5 text-small text-muted" data-testid="minimap-unplaced-reason" data-reason={purchase ? 'purchase' : (unplacedReason ?? undefined)}>
              {purchase
                ? t('work.map.purchase.unplaced')
                : unplacedReason
                ? `${t(unplacedReason === 'not_read_yet' ? 'work.map.unplaced.notReadYet' : 'work.map.unplaced.wider')}${officeDistrict ? ` ${t('work.map.unplaced.officeIn', { place: placeName(officeDistrict, lang, 'in') })}` : ''}`
                : officeDistrict
                  ? t('work.map.unplaced.office', { place: placeName(officeDistrict, lang, 'in') })
                  : t('work.map.unplaced.none')}
            </p>
            {printedDistrict && (
              <p className="mt-1 text-small break-words text-fg" data-testid="minimap-printed-district">
                {t('work.map.unplaced.printedDistrict', { text: printedDistrict })}
              </p>
            )}
            {writtenPlace && (
              <p className="mt-1 text-small break-words text-fg" data-testid="minimap-written">
                {t('work.map.unplaced.written', { text: writtenPlace })}
              </p>
            )}
            {officeDistrict && (
              <Link href={placePath(officeDistrict)} className="tap -my-2 mt-0 inline-flex items-center text-small font-medium">
                {t('work.map.placeLink', { place: placeName(officeDistrict, lang, 'of') })} →
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const colour = stageVar(stage);
  const TypeIcon = WORK_TYPE_ICONS[workType];
  const linkPlace = drawing.places.length === 1 ? drawing.places[0] : drawing.frame;
  return (
    <figure className={cn('overflow-hidden rounded-card border border-line bg-surface', className)} data-testid="minimap" data-precision={drawing.precision}>
      <div className="relative aspect-[8/5] w-full" style={{ backgroundColor: 'var(--map-paper)' }}>
        <svg
          viewBox={`0 0 ${MAP_BOX.width} ${MAP_BOX.height}`}
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 size-full"
          role="img"
          aria-label={t('work.map.label', { place: placeName(linkPlace, lang) })}
        >
          <path d={drawing.framePath} style={{ fill: 'color-mix(in srgb, var(--surface) 75%, var(--map-paper))' }} stroke="var(--muted)" strokeOpacity={0.55} strokeWidth={1.25} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {drawing.childrenPath && <path d={drawing.childrenPath} fill="none" stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
          {drawing.areas.map((a) => (
            <path
              key={a.place.placeId}
              d={a.path}
              data-area={a.place.placeId}
              fill="var(--accent-soft)"
              fillOpacity={0.9}
              stroke="var(--accent)"
              strokeWidth={2}
              strokeDasharray="6 4"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
          ))}
          {drawing.lines.map((d, i) => (
            <g key={i} data-line>
              <path d={d} fill="none" stroke="var(--surface)" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              <path d={d} fill="none" stroke={colour} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>

        {drawing.areas.map(
          (a) =>
            a.label && (
              <span
                key={a.place.placeId}
                aria-hidden
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-small font-semibold whitespace-nowrap text-fg"
                style={{ ...a.label, textShadow: HALO }}
              >
                {placeShortName(a.place, lang)}
              </span>
            ),
        )}

        {drawing.pins.map((p, i) => (
          <span
            key={i}
            data-pin
            aria-hidden
            className="absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white shadow-float ring-2 ring-white"
            style={{ ...p, backgroundColor: colour }}
          >
            <TypeIcon className="size-4" strokeWidth={2.25} />
          </span>
        ))}

        {/* What the outline drawn around the work is: "গাজীপুর জেলা". */}
        <span className="pointer-events-none absolute bottom-2 left-3 text-caption font-medium text-muted" style={{ textShadow: HALO }} data-testid="minimap-frame">
          {placeName(drawing.frame, lang)}
        </span>

        {drawing.inset && (
          <svg
            viewBox={`0 0 ${drawing.inset.width} ${drawing.inset.height}`}
            className="absolute top-2 right-2 h-[4.5rem] w-auto"
            role="img"
            aria-label={t('work.map.inset', { place: placeName(drawing.frame, lang) })}
          >
            <path d={drawing.inset.country} fill="var(--surface)" fillOpacity={0.85} stroke="var(--muted)" strokeOpacity={0.6} strokeWidth={0.75} strokeLinejoin="round" />
            <path d={drawing.inset.here} fill="var(--accent)" stroke="var(--accent)" strokeWidth={0.75} strokeLinejoin="round" />
          </svg>
        )}
      </div>
      <figcaption className="flex flex-col gap-2 border-t border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* A purchase has no site, so no "somewhere in this district" either (third check of
              L1): the badge says it is listed by area, as the caption below does. */}
          {purchase ? (
            <span
              data-testid="minimap-purchase-badge"
              className="inline-flex h-7 items-center rounded-full border border-dotted border-muted bg-surface-2 px-2.5 text-caption whitespace-nowrap text-muted"
            >
              {t('work.map.purchase.badge')}
            </span>
          ) : (
            <PrecisionBadge precision={drawing.precision} lang={lang} />
          )}
        </div>
        <p className="text-small text-fg">{caption(drawing, lang, t, citizenPin, placeSource, purchase)}</p>
        {drawing.named && drawing.places[0] && (
          <p className="text-small text-muted" data-testid="minimap-named">
            {t('work.map.caption.pinNamed', { named: placeName(drawing.named, lang), place: placeName(drawing.places[0], lang, 'in') })}
          </p>
        )}
        <Link href={placePath(linkPlace)} className="tap -my-2 inline-flex w-fit items-center text-small font-medium">
          {t('work.map.placeLink', { place: placeName(linkPlace, lang, 'of') })} →
        </Link>
      </figcaption>
    </figure>
  );
}
