import type { ReactNode } from 'react';
import type { Namespace } from '@/lib/i18n';
import { messagesFor } from '@/lib/i18n/messages';
import { getLang } from '@/lib/i18n/server';
import { I18nProvider } from './I18nProvider';

/**
 * Sends more namespaces to the client components inside it, on top of the ones every page gets
 * (CLIENT_NAMESPACES in src/lib/i18n/messages). Server component:
 *
 *   <ClientMessages namespaces={['contrib']}><ReportForm /></ClientMessages>
 */
export async function ClientMessages({ namespaces, children }: { namespaces: readonly Namespace[]; children: ReactNode }) {
  const lang = await getLang();
  return (
    <I18nProvider lang={lang} messages={messagesFor(lang, namespaces)}>
      {children}
    </I18nProvider>
  );
}
