import type { Metadata, Viewport } from 'next';
import { Providers } from '@/components/providers/Providers';
import { TOKENS } from '@/lib/design/tokens';
import { langTag } from '@/lib/i18n';
import { CLIENT_NAMESPACES, messagesFor } from '@/lib/i18n/messages';
import { getLang, getT, getThemeChoice } from '@/lib/i18n/server';
import { fontVariables } from './fonts';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  const origin = process.env.DESHMAP_ORIGIN;
  return {
    ...(origin ? { metadataBase: new URL(origin) } : {}),
    title: { default: `${t('common.app.name')} — ${t('common.app.tagline')}`, template: `%s · ${t('common.app.name')}` },
    description: t('common.app.description'),
    applicationName: t('common.app.name'),
    appleWebApp: { capable: true, title: t('common.app.name'), statusBarStyle: 'default' },
    formatDetection: { telephone: false },
    // While the preview key is set the site is private and must not be indexed.
    ...(process.env.DESHMAP_PREVIEW_KEY ? { robots: { index: false, follow: false } } : {}),
  };
}

export async function generateViewport(): Promise<Viewport> {
  const choice = await getThemeChoice();
  return {
    width: 'device-width',
    initialScale: 1,
    // The map runs under the notch and the home indicator; the controls keep clear with safe-area insets.
    viewportFit: 'cover',
    themeColor:
      choice === 'auto'
        ? [
            { media: '(prefers-color-scheme: light)', color: TOKENS.light.bg },
            { media: '(prefers-color-scheme: dark)', color: TOKENS.dark.bg },
          ]
        : TOKENS[choice].bg,
  };
}

// `story`: a work's story over the page when opened from inside the app (src/app/@story, round 2 X3).
export default async function RootLayout({ children, story }: { children: React.ReactNode; story: React.ReactNode }) {
  const lang = await getLang();
  const theme = await getThemeChoice();
  return (
    <html lang={langTag(lang)} data-theme={theme === 'auto' ? undefined : theme} className={fontVariables}>
      <head>
        {/* With credentials, so the browser can read the manifest while the preview key is in force. */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body>
        <Providers lang={lang} messages={messagesFor(lang, CLIENT_NAMESPACES)}>
          {children}
          {story}
        </Providers>
      </body>
    </html>
  );
}
