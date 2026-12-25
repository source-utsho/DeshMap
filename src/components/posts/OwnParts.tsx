// What stands on "My page" with a post or a comment of the member's own (docs/specs/network-3-posts, C27,
// C36, C62): who can see it now, and what they were told of it. The state is what is true now; a notice
// is what they were told that day, so each has its time. No hook in here.

import { Ban, EyeOff, Hourglass, UsersRound, type LucideIcon } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { formatDateTime } from '@/lib/format';
import type { Lang, Translator } from '@/lib/i18n';
import { isRuleKey } from '@/lib/posts/rule-keys';
import type { NoticeView, OwnItem, PostState } from '@/lib/posts/types';

const ICONS: Record<PostState, LucideIcon> = { public: UsersRound, waiting: Hourglass, hidden: EyeOff, removed: Ban };

function ruleWords(rule: string, t: Translator): string {
  return t('posts.mine.rule', { rule: t(isRuleKey(rule) ? `posts.rule.${rule}` : 'posts.rule.other') });
}

/** Who can see it now, in words; of a removed one the rule. */
export function OwnState({ item, t }: { item: OwnItem; t: Translator }) {
  const { state } = item;
  // Under a post that is closed to everybody a comment is read by nobody, whatever its own state says.
  const closed = item.kind === 'comment' && state === 'public' && item.comment.page === null;
  const Icon = closed ? EyeOff : ICONS[state];
  const line = closed ? t('posts.mine.comment.closed') : state === 'public' ? t('posts.mine.public') : t(item.kind === 'comment' ? `posts.comment.${state}` : `posts.${state}`);
  const seen = state === 'public' && !closed;
  return (
    <p className={cn('flex gap-2 text-small', seen ? 'text-muted' : 'rounded-xl bg-surface-2 px-3 py-2.5 text-fg')} data-testid="own-state">
      <Icon aria-hidden className="mt-0.75 size-4 flex-none text-muted" />
      <span className="min-w-0">
        {line}
        {(state === 'waiting' || state === 'hidden') && ` ${t('posts.onlyYou')}`}
        {state === 'removed' && item.rule && <span className="mt-1 block">{ruleWords(item.rule, t)}</span>}
      </span>
    </p>
  );
}

/** What stands in the words: which sentence for this notice. */
function noticeWords({ kind, about, rule }: NoticeView, t: Translator): string {
  const what = kind === 'report_decided' && rule ? 'report_removed' : kind;
  return t(about === 'comment' && what !== 'blurred' ? `posts.told.${what}.comment` : `posts.told.${what}`);
}

export interface ToldProps {
  notices: readonly NoticeView[];
  lang: Lang;
  t: Translator;
  /** The rule its state names already. */
  said?: string | null;
  /** What they are about is no longer there: that is said too, except of what somebody else wrote. */
  gone?: boolean;
}

/** What the member was told, the newest first. */
export function Told({ notices, lang, t, said, gone = false }: ToldProps) {
  return (
    <ul className="flex flex-col gap-3">
      {notices.map((notice) => (
        <li key={notice.id} className="text-small text-fg" data-testid="own-notice">
          <p className="flex flex-wrap items-center gap-x-2 text-caption text-muted">
            <time dateTime={notice.at}>{formatDateTime(notice.at, lang)}</time>
            {notice.fresh && <span className="rounded-full bg-accent px-2 font-semibold text-on-accent">{t('posts.mine.fresh')}</span>}
          </p>
          <p>
            {noticeWords(notice, t)}
            {gone && notice.kind !== 'report_decided' && ` ${t(notice.about === 'comment' ? 'posts.comment.delete.gone' : 'posts.delete.gone')}`}
          </p>
          {notice.rule && notice.rule !== said && <p>{ruleWords(notice.rule, t)}</p>}
          {notice.note && <p className="own-words mt-1 whitespace-pre-line">{t('posts.mine.note', { note: notice.note })}</p>}
        </li>
      ))}
    </ul>
  );
}
