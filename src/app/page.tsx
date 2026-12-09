import { HomeShell } from '@/components/shell/HomeShell';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { Mark } from '@/components/ui/Mark';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { StageChip } from '@/components/ui/StageChip';
import { ThemeSwitch } from '@/components/ui/ThemeSwitch';
import { PRECISIONS, STAGE_KEYS } from '@/lib/i18n';
import { getT, getThemeChoice } from '@/lib/i18n/server';
import { basemapTileUrl } from '@/lib/map/config';
import { mapFontFamilies } from './fonts';

/**
 * The map route. There are no works on the map yet (the data is being built), so the sheet holds an
 * honest placeholder: what the map will show and how to read it. Nothing here is invented data.
 */
export default async function Home() {
  const { lang, t } = await getT();
  const themeChoice = await getThemeChoice();

  const header = (
    <div className="px-4 pb-3">
      <div className="mb-4 hidden items-center gap-2.5 lg:flex">
        <Mark className="size-9" />
        <div className="min-w-0">
          <p className="text-card leading-6 font-bold text-fg">{t('common.app.name')}</p>
          <p className="text-caption text-muted">{t('common.app.tagline')}</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <h1 className="min-w-0 flex-1 text-card font-semibold text-fg">{t('map.home.peek.title')}</h1>
        <LanguageSwitch variant="other" />
      </div>
      <p className="truncate text-small text-muted">{t('map.home.peek.summary')}</p>
    </div>
  );

  return (
    <HomeShell tiles={basemapTileUrl()} fonts={mapFontFamilies} sheetHeader={header}>
      <div className="flex flex-col gap-6 px-4 pt-1 pb-8">
        <p className="rounded-card border border-dashed border-line px-4 py-3 text-small text-muted">{t('map.home.data.pending')}</p>

        <section aria-labelledby="home-stages">
          <h2 id="home-stages" className="text-body font-semibold text-fg">
            {t('map.home.intro.heading')}
          </h2>
          <p className="mt-0.5 text-small text-muted">{t('map.home.intro.body')}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {STAGE_KEYS.map((stage) => (
              <li key={stage}>
                <StageChip stage={stage} lang={lang} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="home-precision">
          <h2 id="home-precision" className="text-body font-semibold text-fg">
            {t('map.home.precision.heading')}
          </h2>
          <p className="mt-0.5 text-small text-muted">{t('map.home.precision.body')}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {PRECISIONS.map((precision) => (
              <li key={precision}>
                <PrecisionBadge precision={precision} lang={lang} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="home-settings">
          <h2 id="home-settings" className="text-body font-semibold text-fg">
            {t('map.home.settings.heading')}
          </h2>
          <div className="mt-3 flex flex-wrap gap-3">
            <LanguageSwitch />
            <ThemeSwitch serverChoice={themeChoice} />
          </div>
        </section>
      </div>
    </HomeShell>
  );
}
