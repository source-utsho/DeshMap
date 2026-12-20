'use client';

// The letter on the work page (docs/SPEC.md §3 "The letter"; docs/DESIGN.md "Components"). What the
// visitor types lives in this component's state only: no form, no request, no storage, no
// analytics. The text is written on the phone, and copied, printed or saved from it.

import { Copy, Download, Lock, Printer } from 'lucide-react';
import { useId, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '@/components/providers/I18nProvider';
import { copyText } from '@/components/share/copy';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/Toast';
import { composeLetter, DELIVERY_WAYS, dhakaToday, LETTER_KINDS, letterFileName, type DeliveryWay, type LetterFacts, type LetterKind } from './letter';

const subscribeNever = () => () => {};

const INPUT = 'mt-2 block w-full rounded-2xl border border-line bg-surface px-4 py-3 text-body text-fg placeholder:text-muted focus:outline-2 focus:outline-offset-2 focus:outline-accent';

export function LetterPanel({ facts, today: serverToday, className }: { facts: LetterFacts; today: string; className?: string }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const id = useId();
  const [kind, setKind] = useState<LetterKind>('enquiry');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [question, setQuestion] = useState('');
  const [wanted, setWanted] = useState('');
  const [way, setWay] = useState<DeliveryWay>('photocopy');
  // The page's own address and the phone's date, once it runs on the phone (the server's on the first paint).
  const origin = useSyncExternalStore(subscribeNever, () => window.location.origin, () => '');
  const today = useSyncExternalStore(subscribeNever, () => dhakaToday(new Date()), () => serverToday);
  const onPhone = useSyncExternalStore(subscribeNever, () => true, () => false);

  const text = useMemo(
    () => composeLetter({ kind, facts, entries: { name, address, more: kind === 'rti' ? wanted : question, way }, today, origin, lang, t }),
    [kind, facts, name, address, question, wanted, way, today, origin, lang, t],
  );

  const onCopy = async () => toast(t((await copyText(text)) ? 'work.letter.copied' : 'work.letter.copyFailed'));

  const onPrint = () => {
    // Only the letter prints (globals.css "printing-letter"); the class goes when the print dialog closes.
    const root = document.documentElement;
    const done = () => {
      root.classList.remove('printing-letter');
      window.removeEventListener('afterprint', done);
    };
    root.classList.add('printing-letter');
    window.addEventListener('afterprint', done);
    window.print();
  };

  const onDownload = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = letterFileName(kind, facts.recordId);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className={cn('flex flex-col gap-5', className)} data-testid="letter-panel">
      <fieldset>
        <legend className="text-body font-semibold text-fg">{t('work.letter.kind.label')}</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {LETTER_KINDS.map((k) => {
            const selected = kind === k;
            return (
              <label
                key={k}
                className={cn(
                  'pressable flex min-h-13 cursor-pointer items-start gap-3 rounded-2xl border px-3 py-2.5',
                  selected ? 'border-accent bg-accent-soft shadow-[inset_0_0_0_1px_var(--accent)]' : 'border-line bg-surface hover:border-muted/60',
                )}
                data-testid={`letter-kind-${k}`}
              >
                <input type="radio" name={`${id}-kind`} value={k} checked={selected} onChange={() => setKind(k)} className="sr-only" />
                <span aria-hidden className={cn('mt-0.5 size-5 flex-none rounded-full border-2', selected ? 'border-accent bg-accent shadow-[inset_0_0_0_3px_var(--surface)]' : 'border-line')} />
                <span className="flex min-w-0 flex-col">
                  <span className="text-body font-medium text-fg">{t(`work.letter.kind.${k}`)}</span>
                  <span className="text-small text-muted">{t(`work.letter.kind.${k}.hint`)}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <p className="flex items-start gap-2 rounded-2xl bg-surface-2 px-3 py-2.5 text-small text-fg" data-testid="letter-private">
        <Lock aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
        <span>{t('work.letter.private')}</span>
      </p>

      <div>
        <label htmlFor={`${id}-name`} className="text-body font-semibold text-fg">
          {t('work.letter.name')}
        </label>
        <input id={`${id}-name`} type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={INPUT} data-testid="letter-name" />
      </div>
      <div>
        <label htmlFor={`${id}-address`} className="text-body font-semibold text-fg">
          {t('work.letter.address')}
        </label>
        <textarea id={`${id}-address`} rows={3} autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} className={cn(INPUT, 'resize-y')} data-testid="letter-address" />
      </div>

      {kind === 'rti' && (
        <fieldset>
          <legend className="text-body font-semibold text-fg">{t('work.letter.way.label')}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {DELIVERY_WAYS.map((w) => (
              <label
                key={w}
                className={cn(
                  'pressable inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-small font-medium',
                  way === w ? 'border-accent bg-accent-soft text-fg shadow-[inset_0_0_0_1px_var(--accent)]' : 'border-line bg-surface text-fg',
                )}
                data-testid={`letter-way-${w}`}
              >
                <input type="radio" name={`${id}-way`} value={w} checked={way === w} onChange={() => setWay(w)} className="sr-only" />
                {t(`work.letter.way.${w}`)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div>
        <label htmlFor={`${id}-more`} className="text-body font-semibold text-fg">
          {t(kind === 'rti' ? 'work.letter.more.rti' : 'work.letter.more.enquiry')}
        </label>
        <textarea
          id={`${id}-more`}
          rows={3}
          value={kind === 'rti' ? wanted : question}
          onChange={(e) => (kind === 'rti' ? setWanted : setQuestion)(e.target.value)}
          className={cn(INPUT, 'resize-y')}
          data-testid="letter-more"
        />
      </div>

      <div>
        <h3 className="text-body font-semibold text-fg">{t('work.letter.preview')}</h3>
        <p className="text-small text-muted">{t('work.letter.blanks')}</p>
        <pre
          className="mt-2 max-h-[28rem] overflow-auto rounded-2xl border border-line bg-surface p-4 font-sans text-small break-words whitespace-pre-wrap text-fg"
          lang={lang}
          tabIndex={0}
          aria-label={t('work.letter.preview')}
          data-testid="letter-text"
        >
          {text}
        </pre>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button icon={<Copy aria-hidden className="size-5" />} onClick={() => void onCopy()} data-testid="letter-copy">
          {t('work.letter.copy')}
        </Button>
        <Button variant="outline" icon={<Printer aria-hidden className="size-5" />} onClick={onPrint} data-testid="letter-print">
          {t('work.letter.print')}
        </Button>
        <Button variant="outline" icon={<Download aria-hidden className="size-5" />} onClick={onDownload} data-testid="letter-download">
          {t('work.letter.download')}
        </Button>
      </div>
      <p className="text-small text-muted">{t('work.letter.send')}</p>

      {onPhone &&
        createPortal(
          <div data-letter-print aria-hidden lang={lang}>
            {text}
          </div>,
          document.body,
        )}
    </div>
  );
}
