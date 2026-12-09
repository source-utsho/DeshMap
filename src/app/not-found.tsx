import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { Mark } from '@/components/ui/Mark';
import { getT } from '@/lib/i18n/server';

export default async function NotFound() {
  const { t } = await getT();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <Mark className="size-12" />
      <h1 className="mt-2 text-page font-bold text-fg">{t('common.notFound.title')}</h1>
      <p className="text-body text-muted">{t('common.notFound.body')}</p>
      <Link href="/" className={buttonClass('primary', 'mt-3 no-underline')}>
        {t('common.notFound.home')}
      </Link>
    </main>
  );
}
