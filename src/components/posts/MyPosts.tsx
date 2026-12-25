'use client';

// "My posts and comments" on "My page" (docs/specs/network-3-posts, C7, C27, C30, C36): all that the member has
// posted, the newest first, in every state, each with what they were told of it. What they have not
// seen yet stands before all else, whole, however old the post is. Once it is on the screen the page
// says so to the server by itself, and the mark on the way here goes: nothing that only fetches the
// page (a prefetch, a link checker) does that. Posts and comments are deleted here as everywhere.

import { MessageCircle, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { paneHref } from '@/components/shell/panes';
import { buttonClass } from '@/components/ui/Button';
import { formatDateTime } from '@/lib/format';
import { forgetSavedWith } from '@/lib/offline/saved';
import { postPath } from '@/lib/posts/paths';
import type { CommentsNow, MyPosts as Own, NoticeView, OwnItem } from '@/lib/posts/types';
import { DeleteComment } from './Comments';
import { GoneLine } from './GoneLine';
import { askOwnPart, beside, countsOf, deletedHere, endOf, goOn, keepCounts, keepDeleted, withOlder, type End, type Listed } from './list';
import { LivePost } from './LivePost';
import { OlderPosts } from './OlderPosts';
import { OwnState, Told } from './OwnParts';
import { PageName } from './PostCard';

/** `left`: of a comment, the comments its post has without it. `follow`: the focus is still at the question, so it goes on to the next item. */
type Gone = (item: OwnItem, how: 'deleted' | 'gone', comment?: { left: CommentsNow | null; follow: boolean }) => void;

/** Says that these were on the screen. When it does not arrive they are new the next time as well. */
function tellSeen(seen: string[]): void {
  void fetch('/api/posts/notices', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seen }) }).catch(() => {});
}

/** What was new when the page was opened stays on top while it is open, with what has come since. */
function withNews(before: Own['news'], now: Own['news']): Own['news'] {
  const add = <T extends { id: string }>(old: T[], fresh: T[]) => [...fresh, ...old.filter((o) => !fresh.some((f) => f.id === o.id))];
  return { posts: add(before.posts, now.posts), alone: add(before.alone, now.alone) };
}

export function MyPosts({ first, news, told }: Own) {
  const { t } = useI18n();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  /** What gets the focus once it is drawn: an item by its id, or the section's title. */
  const focus = useRef<string | 'title' | null>(null);
  const [shown, setShown] = useState<Listed<OwnItem>>(first);
  const [top, setTop] = useState(news);
  const [drawn, setDrawn] = useState(first);
  const [gone, setGone] = useState(deletedHere);
  /** The line in the place of the last one that went: in which list, and under which item (null: at its top). */
  const [line, setLine] = useState<{ words: string; how: 'done' | 'gone'; list: 'new' | 'all'; after: string | null } | null>(null);
  // Drawn again: the member has another name now, or something new was told. As in PostList.
  if (drawn !== first) {
    setDrawn(first);
    setShown(goOn(shown, first));
    setTop(withNews(top, news));
  }

  const newOnes = top.posts.filter((o) => !gone.includes(o.id));
  const others = shown.posts.filter((o) => !gone.includes(o.id) && !top.posts.some((n) => n.id === o.id));
  const all = [...newOnes, ...others];
  // Drawn again, the page counts what stands on top among what was told before.
  const before = told.filter((n) => !top.alone.some((a) => a.id === n.id));

  // Seen, once each: when they are on a screen that somebody has in front of them.
  const sent = useRef(new Set<string>());
  /** Something here has changed what other screens show. */
  const changed = useRef(false);
  useEffect(() => {
    const seen = () => {
      const ids = [...news.posts.flatMap((o) => o.notices), ...news.alone].filter((n) => n.fresh && !sent.current.has(n.id)).map((n) => n.id);
      if (ids.length === 0 || document.visibilityState !== 'visible') return;
      for (const id of ids) sent.current.add(id);
      changed.current = true;
      tellSeen(ids);
    };
    seen();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [news]);
  // Back shows a page as it was drawn before, with the mark and what was deleted here: it is asked for again on leaving.
  useEffect(
    () => () => {
      if (changed.current) router.refresh();
    },
    [router],
  );

  useEffect(() => {
    const to = focus.current;
    focus.current = null;
    if (!to) return;
    const el = to === 'title' ? box.current?.closest('section')?.querySelector<HTMLElement>('h2') : box.current?.querySelector<HTMLElement>(`[data-item="${to}"]`);
    // An item stands where the finger was already; the title may be out of sight.
    el?.focus({ preventScroll: to !== 'title' });
  }, [shown, gone]);

  const onGone: Gone = (item, how, { left, follow } = { left: null, follow: true }) => {
    const { kind, id } = item;
    const next = beside(all, id);
    if (follow) focus.current = next.after ?? next.before ?? 'title';
    // The post it stood under may be the member's own, and on this screen.
    const under = kind === 'comment' ? all.find((o) => o.id === item.comment.postId) : undefined;
    if (left && under?.kind === 'post') keepCounts(under.id, { ...countsOf(under.post), ...left });
    changed.current = true;
    setGone((ids) => [...ids, id]);
    const done = how === 'deleted' ? 'done' : 'gone';
    const isNew = newOnes.some((o) => o.id === id);
    setLine({ words: t(kind === 'comment' ? `posts.comment.delete.${done}` : `posts.delete.${done}`), how: done, list: isNew ? 'new' : 'all', after: beside(isNew ? newOnes : others, id).before });
  };

  const now = useRef({ shown, all });
  useEffect(() => {
    now.current = { shown, all };
  });
  const onPart = (part: Listed<OwnItem>, from: End, follow: boolean): boolean => {
    const list = withOlder(now.current.shown, part, from);
    if (!list) return false;
    if (follow) {
      const here = new Set(now.current.all.map((o) => o.id));
      const fresh = list.posts.slice(now.current.shown.posts.length).find((o) => !gone.includes(o.id) && !here.has(o.id));
      focus.current = (fresh ?? now.current.all.at(-1))?.id ?? 'title';
    }
    setShown((shown) => withOlder(shown, part, from) ?? shown);
    return true;
  };

  const end = endOf(shown);
  // Seen where it was; a screen reader hears it from the status line.
  const place = line && <GoneLine how={line.how} words={line.words} />;
  const list = (name: 'new' | 'all', part: OwnItem[]) =>
    (part.length > 0 || line?.list === name) && (
      <ul className="flex flex-col gap-3">
        {line?.list === name && line.after === null && place}
        {part.map((item) => (
          <Fragment key={item.id}>
            <Item item={item} onGone={onGone} />
            {line?.after === item.id && place}
          </Fragment>
        ))}
      </ul>
    );
  const [listOfNew, listOfAll] = [list('new', newOnes), list('all', others)];
  const someNew = top.alone.length > 0 || Boolean(listOfNew);
  return (
    <div ref={box} className="flex flex-col gap-6">
      <p role="status" className="sr-only empty:absolute">
        {line && <span key={gone.length}>{line.words}</span>}
      </p>
      {someNew && (
        <div className="flex flex-col gap-3" data-testid="my-news">
          <h3 className="text-body font-semibold text-fg">{t('posts.mine.news')}</h3>
          {top.alone.length > 0 && <ToldAlone notices={top.alone} />}
          {listOfNew}
        </div>
      )}
      {(listOfAll || end) && (
        <div className="flex flex-col gap-3">
          {someNew && <h3 className="text-body font-semibold text-fg">{t('posts.mine.all')}</h3>}
          {listOfAll}
          {end && <OlderPosts ask={askOwnPart} end={end} onPart={onPart} />}
        </div>
      )}
      {all.length === 0 && !end && (
        <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line px-4 py-5 text-center">
          <p className="text-body text-fg" data-testid="my-posts-none">
            {t('posts.mine.none')}
          </p>
          {/* Loaded anew, not by the router: the panes of the map look at the address when they are made, and then it is still this page's. */}
          <a href={paneHref('/', 'stories')} className={buttonClass('soft', 'no-underline')}>
            {t('posts.mine.start')}
          </a>
        </div>
      )}
      {before.length > 0 && (
        <div className="flex flex-col gap-3" data-testid="my-told">
          <h3 className="text-body font-semibold text-fg">{t('posts.mine.told.before')}</h3>
          <ToldAlone notices={before} />
        </div>
      )}
    </div>
  );
}

/** Told of what has no place in the list: it is no longer there, or somebody else's. */
function ToldAlone({ notices }: { notices: NoticeView[] }) {
  const { lang, t } = useI18n();
  return (
    <div className="rounded-card border border-line bg-surface px-4 py-3">
      <Told notices={notices} lang={lang} t={t} gone />
    </div>
  );
}

/* ───────────── one of them ───────────── */

function Item({ item, onGone }: { item: OwnItem; onGone: Gone }) {
  const { lang, t } = useI18n();
  const titleId = useId();
  return (
    <li tabIndex={-1} className="scroll-mt-20 rounded-card" data-testid="own-item" data-item={item.id}>
      {item.kind === 'comment' ? (
        <OwnCommentCard item={item} onGone={onGone} />
      ) : item.state === 'removed' ? (
        <Card title={t('posts.mine.post')} at={item.at}>
          <PageName post={item.post} lang={lang} t={t} />
          <OwnState item={item} t={t} />
        </Card>
      ) : (
        <LivePost post={item.post} member note={<OwnState item={item} t={t} />} onGone={(_, how) => onGone(item, how)} />
      )}
      {item.notices.length > 0 && (
        <div role="group" aria-labelledby={titleId} className="mt-2 ml-4 border-l-2 border-line pl-3">
          <h4 id={titleId} className="mb-1.5 text-small font-semibold text-fg">
            {t('posts.mine.told')}
          </h4>
          <Told notices={item.notices} lang={lang} t={t} said={item.state === 'removed' ? item.rule : null} />
        </div>
      )}
    </li>
  );
}

function Card({ title, at, children }: { title: string; at: string; children: ReactNode }) {
  const { lang } = useI18n();
  return (
    <article className="flex flex-col gap-1.5 rounded-card border border-line bg-surface px-4 py-3">
      <header>
        <h3 className="text-small leading-6 font-semibold text-fg">{title}</h3>
        <time dateTime={at} className="block text-caption text-muted">
          {formatDateTime(at, lang)}
        </time>
      </header>
      {children}
    </article>
  );
}

/** A comment: its words, its state, and the way to the post it stands under. */
function OwnCommentCard({ item, onGone }: { item: Extract<OwnItem, { kind: 'comment' }>; onGone: Gone }) {
  const { lang, t } = useI18n();
  const { page, postId, body } = item.comment;
  const [asking, setAsking] = useState(false);
  const again = useRef<HTMLButtonElement>(null);
  return (
    <Card title={t('posts.mine.comment')} at={item.at}>
      {page && (
        <Link href={postPath(postId)} className="flex min-h-11 items-center gap-1.5 py-1.5 text-small font-medium no-underline hover:underline" data-testid="own-comment-post">
          <MessageCircle aria-hidden className="size-4 flex-none" />
          <span className="clamp-3 min-w-0 [overflow-wrap:anywhere]">
            <span className="sr-only">{t('posts.mine.comment.on')} </span>
            {lang === 'bn' ? page.titleBn : page.titleEn}
          </span>
        </Link>
      )}
      <OwnState item={item} t={t} />
      {body && (
        <p className="own-words text-body whitespace-pre-line text-fg" data-testid="comment-body">
          {body}
        </p>
      )}
      {item.state !== 'removed' &&
        (asking ? (
          <DeleteComment
            id={item.id}
            onGone={(id, left, follow) => {
              keepDeleted(id);
              void forgetSavedWith(id); // nor does it stay on the phone, for reading offline
              onGone(item, left ? 'deleted' : 'gone', { left, follow });
            }}
            onKeep={() => {
              setAsking(false);
              requestAnimationFrame(() => again.current?.focus());
            }}
          />
        ) : (
          <button
            ref={again}
            type="button"
            onClick={() => setAsking(true)}
            className="pressable -mb-2 -ml-2.5 inline-flex min-h-11 min-w-11 items-center gap-1.5 self-start rounded-full px-2.5 text-small text-st-overdue"
            data-testid="comment-delete"
          >
            <Trash2 aria-hidden className="size-4 flex-none" />
            {t('posts.delete')}
          </button>
        ))}
    </Card>
  );
}
