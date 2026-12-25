'use client';

import { CircleCheck, Send } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button, buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { call } from '@/lib/contrib/client';
import { MAX_REPORT_LETTERS, MIN_PIN_ZOOM, checkReportText, type PhotoTag, type ReportCategory } from '@/lib/contrib/rules';
import type { GeoJsonGeometry } from '@/lib/data/types';
import { workPath } from '@/lib/ids';
import type { BBox } from '@/lib/map/config';
import type { MapFonts } from '@/lib/map/style';
import { KIND_ICON_NODES } from './kind-icons';
import { PhotoPicker, type PickedPhoto } from './PhotoPicker';
import { PinPicker, type Pin } from './PinPicker';
import { LegalNote } from '@/components/legal/LegalNote';
import { ReportFields } from './ReportFields';
import { SiteConfirm } from './SiteConfirm';
import { siteWords } from './words';
import type { ConfirmAnswer } from '@/lib/contrib/confirm';

export type ContributeKind = 'photos' | 'pin' | 'report' | 'confirm';
const BASE_KINDS: ContributeKind[] = ['photos', 'pin', 'report'];

/** The words for a refusal of /api/contrib (its problem `type`). */
function errorKey(code: string) {
  switch (code) {
    case 'offline':
      return 'contrib.error.offline' as const;
    case 'rate_limited':
      return 'contrib.error.rate_limited' as const;
    case 'blocked':
      return 'contrib.page.blocked' as const;
    case 'too_many_pending':
      return 'contrib.error.too_many_pending' as const;
    case 'zoom_in':
      return 'contrib.pin.zoomIn' as const;
    case 'outside_bangladesh':
      return 'contrib.error.outside_bangladesh' as const;
    case 'photos_not_found':
      return 'contrib.error.photos_not_found' as const;
    case 'no_such_work':
      return 'contrib.error.no_such_work' as const;
    case 'empty_report':
      return 'contrib.report.needText' as const;
    case 'no_such_site':
      return 'contrib.error.no_such_site' as const;
    case 'already_answered':
      return 'contrib.error.already_answered' as const;
    case 'closed':
      return 'contrib.error.closed' as const;
    default:
      return 'contrib.error.generic' as const;
  }
}

export interface ContributeFormsProps {
  /** The work's address (its anchor record id). */
  recordId: string;
  initial: ContributeKind | null;
  defaultTag: PhotoTag;
  map: { tiles: string; fonts: MapFonts; bbox: BBox | null; outline: string | null; known: GeoJsonGeometry[] };
  /** The work's sites a visitor may answer "Is this the site?" about (docs/LOCATE.md method 8); none: no such tab. */
  sites?: string[];
  /** People's posts are on: photos and reports are posts (network step 3, C66), and the place and the site check are what is left here. */
  posts?: boolean;
}

/**
 * What a citizen can add to a work, one kind at a time (docs/SPEC.md §8): photos, the site on the
 * map, or a report. Each is sent on its own and waits for a moderator; the page then says so and
 * offers the next thing. The chosen kind is kept in the address (?add=), so a reload stays put.
 */
export function ContributeForms({ recordId, initial, defaultTag, map, sites = [], posts = false }: ContributeFormsProps) {
  const { t } = useI18n();
  const KINDS: ContributeKind[] = posts ? (sites.length ? ['pin', 'confirm'] : ['pin']) : sites.length ? ['confirm', ...BASE_KINDS] : BASE_KINDS;
  const several = KINDS.length > 1;
  const first = posts ? 'pin' : 'photos';
  const [site, setSite] = useState<string | null>(sites[0] ?? null);
  const [answer, setAnswer] = useState<ConfirmAnswer | null>(null);
  const id = useId();
  const [kind, setKind] = useState<ContributeKind>(initial === 'confirm' && !sites.length ? first : (initial ?? first));
  const [sent, setSent] = useState<ContributeKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState<Pin | null>(null);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [text, setText] = useState('');
  const [missing, setMissing] = useState<'category' | 'text' | null>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  /** With posts on, the address of an old form stays until something is chosen here: what the page says about it goes with it. */
  const asCame = useRef(posts);

  useEffect(() => {
    if (asCame.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('add') !== kind) {
      url.searchParams.set('add', kind);
      window.history.replaceState(window.history.state, '', url);
    }
  }, [kind]);

  const choose = (next: ContributeKind) => {
    asCame.current = false;
    setKind(next);
    setError(null);
    setMissing(null);
  };

  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (i + d + KINDS.length) % KINDS.length;
    choose(KINDS[next]);
    tabs.current[next]?.focus();
  };

  const ready = photos.filter((p) => p.status === 'ready' && p.mediaId);
  const canSend =
    !busy &&
    (kind === 'pin'
      ? pin !== null && pin.zoom >= MIN_PIN_ZOOM
      : kind === 'photos'
        ? photos.length > 0 && ready.length === photos.length
        : kind === 'confirm'
          ? site !== null && answer !== null
          : true);

  const send = async () => {
    setError(null);
    let body: Record<string, unknown>;
    if (kind === 'pin') {
      if (!pin) return;
      body = { kind, recordId, lng: pin.lng, lat: pin.lat, zoom: Math.round(pin.zoom * 10) / 10 };
    } else if (kind === 'photos') {
      body = { kind, recordId, photos: ready.map((p) => ({ mediaId: p.mediaId, tag: p.tag })) };
    } else if (kind === 'confirm') {
      if (!site || !answer) return;
      body = { kind, recordId, placeKey: site, answer };
    } else {
      if (!category) return setMissing('category');
      const checked = checkReportText(text);
      if (!checked.ok) return setMissing(checked.reason === 'too_long' ? null : 'text');
      setMissing(null);
      body = { kind, recordId, category, text: checked.text };
    }
    setBusy(true);
    const result = await call<{ id: string }>('/api/contrib', { body });
    setBusy(false);
    if (!result.ok) {
      setError(result.code === 'report_too_long' ? t('contrib.report.tooLong', { max: MAX_REPORT_LETTERS }) : t(errorKey(result.code)));
      return;
    }
    setSent(kind);
    if (kind === 'pin') setPin(null);
    if (kind === 'photos') setPhotos([]);
    if (kind === 'confirm') setAnswer(null);
    if (kind === 'report') {
      setCategory(null);
      setText('');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (sent) {
    return (
      <div className="rounded-card border border-line bg-surface px-5 py-7 text-center" role="status" data-testid="contrib-sent">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent">
          <CircleCheck aria-hidden className="size-8" />
        </span>
        <h2 className="mt-4 text-title font-semibold text-fg">{t('contrib.sent.title')}</h2>
        <p className="mx-auto mt-2 max-w-md text-body text-muted">{t(sent === 'confirm' ? 'contrib.confirm.sent' : 'contrib.sent.body')}</p>
        <div className="mt-6 flex flex-col items-stretch gap-2 sm:flex-row sm:justify-center">
          {several && (
            <Button
              variant="primary"
              onClick={() => {
                setSent(null);
                choose(KINDS[(KINDS.indexOf(sent) + 1) % KINDS.length]);
              }}
            >
              {t('contrib.sent.more')}
            </Button>
          )}
          <Link href="/me" className={buttonClass('outline', 'no-underline')}>
            {t('contrib.sent.me')}
          </Link>
          <Link href={workPath(recordId)} className={buttonClass('ghost', 'no-underline')}>
            {t('contrib.sent.work')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2 className="text-body font-semibold text-fg" id={`${id}-choose`}>
        {several ? t('contrib.page.choose') : t(`contrib.kind.${KINDS[0]}`)}
      </h2>
      {several && (
        <div role="tablist" aria-labelledby={`${id}-choose`} className={cn('mt-2 grid gap-2', KINDS.length === 4 ? 'grid-cols-4' : KINDS.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
          {KINDS.map((k, i) => {
            const selected = kind === k;
            return (
              <button
                key={k}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${id}-tab-${k}`}
                aria-selected={selected}
                aria-controls={`${id}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => choose(k)}
                onKeyDown={(e) => onTabKey(e, i)}
                data-testid={`tab-${k}`}
                className={cn(
                  'pressable flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-2 text-small font-medium',
                  selected ? 'border-accent bg-accent-soft text-fg shadow-[inset_0_0_0_1px_var(--accent)]' : 'border-line bg-surface text-muted hover:text-fg',
                )}
              >
                <span className={cn(selected ? 'text-accent' : 'text-muted')}>{KIND_ICON_NODES[k]}</span>
                {t(`contrib.kind.${k}`)}
              </button>
            );
          })}
        </div>
      )}

      <div ref={panel} role={several ? 'tabpanel' : 'group'} id={`${id}-panel`} aria-labelledby={several ? `${id}-tab-${kind}` : `${id}-choose`} className={several ? 'mt-5' : 'mt-1'} data-testid={`panel-${kind}`}>
        <p className="mb-4 text-small text-muted">
          {kind === 'photos' ? t('contrib.photos.howTo') : kind === 'pin' ? t('contrib.pin.howTo') : kind === 'confirm' ? t('contrib.confirm.mapNote') : t('contrib.page.rules')}
        </p>
        {kind === 'confirm' && (
          <>
            {sites.length > 1 && (
              <div className="mb-3 flex flex-col gap-2" role="radiogroup" aria-label={t('contrib.kind.confirm')}>
                {sites.map((key) => (
                  <label key={key} className="pressable flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-line bg-surface px-3 text-small text-fg has-[:checked]:border-accent">
                    <input type="radio" name={`${id}-site`} checked={site === key} onChange={() => setSite(key)} className="accent-[var(--accent)]" />
                    {siteWords(key, t)}
                  </label>
                ))}
              </div>
            )}
            <SiteConfirm value={answer} onChange={setAnswer} note={site ? t('contrib.confirm.about', { site: siteWords(site, t) }) : undefined} />
          </>
        )}
        {kind === 'photos' && (
          <>
            <PhotoPicker photos={photos} setPhotos={setPhotos} defaultTag={defaultTag} onError={setError} />
            <p className="mt-4 text-caption text-muted">{t('contrib.photos.privacy')}</p>
          </>
        )}
        {kind === 'pin' && <PinPicker {...map} posts={posts} value={pin} onChange={setPin} />}
        {kind === 'report' && (
          <ReportFields
            category={category}
            text={text}
            onCategory={(c) => {
              setCategory(c);
              if (missing === 'category') setMissing(null);
            }}
            onText={(v) => {
              setText(v);
              if (missing === 'text') setMissing(null);
            }}
            missing={missing}
          />
        )}
      </div>

      {/* The one primary action, kept in reach of the thumb while the form scrolls (on a phone). */}
      <div
        className={cn(
          'z-10 -mx-4 mt-6 border-t border-line bg-bg/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur supports-[backdrop-filter]:bg-bg/85 lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:pb-0 lg:backdrop-blur-none',
          // Sticky only where the form is long; over the small map it would hide the very thing to tap.
          kind === 'pin' ? 'static' : 'sticky bottom-0 lg:static',
        )}
      >
        {error && (
          <p role="alert" className="mb-2 text-small font-medium text-st-overdue" data-testid="contrib-error">
            {error}
          </p>
        )}
        {kind === 'photos' && photos.length > 0 && ready.length < photos.length && !error && <p className="mb-2 text-caption text-muted">{t('contrib.photos.wait')}</p>}
        <Button variant="primary" className="w-full" onClick={() => void send()} busy={busy} disabled={!canSend} icon={<Send aria-hidden className="size-5" />} data-testid="contrib-send">
          {kind === 'photos'
            ? photos.length
              ? t('contrib.photos.send', { n: photos.length })
              : t('contrib.photos.sendNone')
            : kind === 'pin'
              ? t('contrib.pin.send')
              : kind === 'confirm'
                ? t('contrib.confirm.send')
                : t('contrib.report.send')}
        </Button>
        <LegalNote className="mt-2" />
      </div>
    </div>
  );
}
