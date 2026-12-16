'use client';

// What "Pin it here" sends, shown before it is sent (docs/DESIGN.md "Capture and Find it"): the
// phone's position as a dot with its accuracy at true scale, the works' pins and lines already
// known around it (from the near tile the phone holds), a 50 m scale and the coordinates in
// figures. Drawn here as SVG from what is on the phone: no map tile is fetched for it, so nothing
// about the position leaves the phone before "Send".

import { useI18n } from '@/components/providers/I18nProvider';
import type { Fix } from '@/lib/contrib/confirm';
import { formatNumber } from '@/lib/format';
import type { NearSite } from './near';

const W = 280;
const H = 150;
/** Metres across the drawing. */
const SPAN = 240;

export function HereDot({ fix, sites }: { fix: Fix; sites: readonly NearSite[] }) {
  const { lang, t } = useI18n();
  const k = W / SPAN;
  const mx = 111_320 * Math.cos((fix.lat * Math.PI) / 180);
  const xy = ([lng, lat]: readonly [number, number]) => [W / 2 + (lng - fix.lng) * mx * k, H / 2 - (lat - fix.lat) * 110_574 * k] as const;
  const r = Math.max(4, fix.accuracy * k);
  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-surface-2" data-testid="here-dot">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={t('capture.pinHere.map')} className="block">
        <rect width={W} height={H} fill="var(--surface-2)" />
        {sites.map((s, n) =>
          'pin' in s ? (
            <circle key={`${n}-${s.key}`} cx={xy(s.pin)[0]} cy={xy(s.pin)[1]} r={5} fill="var(--muted)" opacity={0.7} />
          ) : (
            s.line.map((part, i) => (
              <polyline key={`${n}-${s.key}-${i}`} points={part.map((p) => xy(p).join(',')).join(' ')} fill="none" stroke="var(--muted)" strokeWidth={3} opacity={0.6} />
            ))
          ),
        )}
        <circle cx={W / 2} cy={H / 2} r={r} fill="var(--river)" opacity={0.14} />
        <circle cx={W / 2} cy={H / 2} r={8} fill="var(--river)" stroke="var(--surface)" strokeWidth={3} />
        <line x1={12} y1={H - 12} x2={12 + 50 * k} y2={H - 12} stroke="var(--fg)" strokeWidth={2} />
        <text x={12} y={H - 18} fontSize={11} fill="var(--fg)">
          {t('capture.which.distance.m', { n: formatNumber(50, lang) })}
        </text>
      </svg>
      <figcaption className="px-3 py-2 font-mono text-caption text-muted num">
        {formatNumber(fix.lat, lang, { maxDecimals: 5 })}, {formatNumber(fix.lng, lang, { maxDecimals: 5 })}
      </figcaption>
    </figure>
  );
}
