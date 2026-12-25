'use client';

// The comments of a post, under it at its own address (docs/specs/network-3-posts, C7, C31, C33):
// oldest first, the first 50 with the page from the server, "More comments" for the next ones. A
// member's own new comment stands at the end at once, and "Delete", with a second step, under each of
// their own. After either, the page is asked for again behind it: others may have written meanwhile.
// The box to write in is code of its own, fetched when a finger comes down on its button.

import { LoaderCircle, MessageCircle, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { SAID } from '@/components/join/join-client';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button, buttonClass } from '@/components/ui/Button';
import { partOr } from '@/components/ui/lazy-part';
import { useToast } from '@/components/ui/Toast';
import { formatDateTime } from '@/lib/format';
import { forgetSavedWith } from '@/lib/offline/saved';
import type { CommentList, CommentsNow, CommentView, PostItem } from '@/lib/posts/types';
import { actLine, askComments, dropComment, goOnReading, type ActProblem, type SentComment } from './acts';
import { countsOf, keepCounts, stillIn, useCounts } from './list';
import { show, useMemberAction } from './member-action';
import { askName } from './my-name';
import { Mark } from './PostCard';

const loadBox = () => import('./CommentBox').then((m) => m.CommentBox);
const CommentBox = dynamic(partOr(loadBox), {
  ssr: false,
  loading: () => (
    <span className="flex min-h-11 items-center justify-center">
      <LoaderCircle aria-hidden className="dm-spinner size-5 text-muted" />
    </span>
  ),
});

export interface CommentsProps {
  /** The post they are on, which everybody may see. */
  post: PostItem;
  /** The first of them, as the server has them at this drawing of the page. */
  first: CommentList;
  /** The reader is signed in. */
  member: boolean;
}

export function Comments({ post, first, member }: CommentsProps) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const box = useRef<HTMLElement>(null);
  /** What gets the focus once it is drawn: a comment by its id, or the heading. `stays`: nothing, and what has it stays in sight. */
  const focus = useRef<string | 'title' | 'stays' | null>(null);
  const titleId = useId();

  const [shown, setShown] = useState(first);
  const [drawn, setDrawn] = useState(first);
  /** Written here, until the list has them. */
  const [added, setAdded] = useState<CommentView[]>([]);
  /** Deleted here: an answer that was on its way may still bring them. */
  const [gone, setGone] = useState<readonly string[]>([]);
  const [writing, setWriting] = useState(false);
  if (drawn !== first) {
    setDrawn(first);
    setShown(goOnReading(shown, first));
  }
  const { comments: n } = useCounts(post);

  const listed = shown.comments.filter((c) => !gone.includes(c.id));
  const mine = added.filter((c) => !gone.includes(c.id) && !shown.comments.some((s) => s.id === c.id));

  useEffect(() => {
    const to = focus.current;
    focus.current = null;
    // Fifty more above the box somebody is writing in push it off the screen.
    if (to === 'stays') show(box.current?.querySelector<HTMLElement>('textarea:focus') ?? null);
    else if (to) box.current?.querySelector<HTMLElement>(to === 'title' ? 'h2' : `[data-comment="${to}"]`)?.focus();
  }, [shown, gone, added]);

  const { opener, busy, reach, tap, signIn, joinSheet } = useMemberAction({
    member,
    intent: `comment.${post.id}`,
    lead: t('posts.comment.lead'),
    run: () => setWriting(true),
    preload: () => {
      askName();
      void loadBox().catch(() => {});
    },
  });

  const onSent = ({ comment, comments, readAt }: SentComment) => {
    keepCounts(post.id, { ...countsOf(post), comments, readAt });
    focus.current = comment.id;
    setAdded((all) => [...all, comment]);
    setWriting(false);
    toast(t('posts.comment.sent'), SAID);
    router.refresh();
  };

  const onGone: OnGone = (id, left, follow) => {
    if (left) keepCounts(post.id, { ...countsOf(post), ...left });
    const all = [...listed, ...mine];
    if (follow) focus.current = all[all.findIndex((c) => c.id === id) + 1]?.id ?? 'title';
    setGone((ids) => [...ids, id]);
    void forgetSavedWith(id); // nor does it stay on the phone, for reading offline
    toast(t(left ? 'posts.comment.delete.done' : 'posts.comment.delete.gone'), SAID);
    router.refresh();
  };

  const onPart = (part: CommentList, follow: boolean) => {
    const seen = new Set(shown.comments.map((c) => c.id));
    const fresh = part.comments.filter((c) => !seen.has(c.id));
    focus.current = !follow ? 'stays' : (fresh.find((c) => !gone.includes(c.id))?.id ?? 'title');
    setShown({ ...part, comments: [...shown.comments, ...fresh] });
  };

  const one = (comment: CommentView) => <Comment key={comment.id} comment={comment} onGone={onGone} />;
  return (
    <section ref={box} aria-labelledby={titleId} className="mt-3 flex flex-col gap-3" data-testid="comments">
      <h2 id={titleId} tabIndex={-1} className="scroll-mt-20 text-title font-semibold text-fg" data-testid="comments-title">
        {n > 0 ? t('posts.comments', { n }) : t('posts.comments.open')}
      </h2>
      {(listed.length > 0 || mine.length > 0 || shown.next) && (
        // One list, and one key for a comment wherever it stands: one just written stays the same
        // element when the server's list has it, with the focus and the question that is open there.
        <ol className="flex flex-col gap-2">
          {[
            ...listed.map(one),
            shown.next && <MoreComments key="more" postId={post.id} cursor={shown.next} onPart={onPart} />,
            shown.ended && (
              <li key="ended" className="py-1 text-center text-small text-balance text-muted" data-testid="comments-ended">
                {t('posts.comments.ended', { n: listed.length })}
              </li>
            ),
            ...mine.map(one),
          ]}
        </ol>
      )}
      {writing ? (
        <CommentBox
          open
          postId={post.id}
          lang={lang}
          member={member}
          waits={busy}
          onSignIn={member ? signIn : tap}
          onClose={() => setWriting(false)}
          onSent={onSent}
        />
      ) : (
        <button ref={opener} type="button" aria-busy={busy || undefined} onPointerDown={reach} onClick={tap} className={buttonClass('soft', 'w-full')} data-testid="comment-button">
          {busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : <MessageCircle aria-hidden className="size-5" />}
          {t('posts.comment.button')}
        </button>
      )}
      {joinSheet}
    </section>
  );
}

/* ───────────── one comment ───────────── */

/** `left`: the post's comments without it; null: it was not there any more. `follow`: the focus is still at the question, so it goes on to the next one. */
type OnGone = (id: string, left: CommentsNow | null, follow: boolean) => void;

function Comment({ comment, onGone }: { comment: CommentView; onGone: OnGone }) {
  const { lang, t } = useI18n();
  const [asking, setAsking] = useState(false);
  const again = useRef<HTMLButtonElement>(null);
  const name = comment.name ?? t('posts.nobody');
  return (
    <li tabIndex={-1} className="scroll-mt-20 rounded-card border border-line bg-surface px-4 py-3" data-testid="comment" data-comment={comment.id}>
      <div className="flex items-start gap-2.5">
        <Mark name={comment.name} mark={comment.mark} />
        <div className="min-w-0 flex-1">
          <h3 className="own-words text-small leading-6 font-semibold text-fg" data-testid="comment-name">
            {name}
          </h3>
          <time dateTime={comment.at} className="block text-caption text-muted">
            {formatDateTime(comment.at, lang)}
          </time>
          <p className="own-words mt-1 text-body whitespace-pre-line text-fg" data-testid="comment-body">
            {comment.body}
          </p>
        </div>
      </div>
      {comment.mine &&
        (asking ? (
          <DeleteComment
            id={comment.id}
            onGone={onGone}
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
            className="pressable -mb-2 ml-10 inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full px-2.5 text-small text-st-overdue"
            data-testid="comment-delete"
          >
            <Trash2 aria-hidden className="size-4 flex-none" />
            {t('posts.delete')}
          </button>
        ))}
    </li>
  );
}

/** The question before a comment is deleted. It starts at "Keep it"; the dangerous answer looks like one, as for a post (PostMenu). */
export function DeleteComment({ id, onGone, onKeep }: { id: string; onGone: OnGone; onKeep: () => void }) {
  const { lang, t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActProblem | null>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => keep.current?.focus({ preventScroll: true }), []);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    group.current?.scrollIntoView({ block: 'nearest' });
  }, [problem]);

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const answer = await dropComment(id, lang);
    if (!('key' in answer)) return onGone(id, answer, stillIn(group.current));
    if (answer.key === 'gone') return onGone(id, null, stillIn(group.current));
    setProblem(answer);
    setBusy(false);
  };

  return (
    <div ref={group} role="group" aria-labelledby={titleId} className="mt-3 scroll-my-3 border-t border-line pt-3" data-testid="comment-delete-question">
      <h4 id={titleId} className="text-body font-semibold text-fg">
        {t('posts.comment.delete.title')}
      </h4>
      <p className="mt-1 text-small text-muted">{t('posts.comment.delete.what')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button ref={keep} onClick={() => busy || onKeep()} aria-disabled={busy || undefined} data-testid="comment-delete-keep">
          {t('posts.delete.keep')}
        </Button>
        <Button
          variant="outline"
          className="border-st-overdue! text-st-overdue!"
          icon={busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : undefined}
          onClick={() => void remove()}
          aria-disabled={busy || undefined}
          data-testid="comment-delete-yes"
        >
          {t('posts.delete.yes')}
        </Button>
      </div>
      <div role="alert" className="text-small text-fg empty:absolute" data-testid="comment-delete-problem">
        {problem && <p className="mt-3">{problem.key === 'signedOut' ? t('posts.delete.signedOut') : actLine(problem, t)}</p>}
        {problem?.key === 'signedOut' && (
          <Link href="/me" className={buttonClass('soft', 'mt-2 no-underline')}>
            {t('posts.delete.signIn')}
          </Link>
        )}
      </div>
    </div>
  );
}

/* ───────────── the next ones ───────────── */

/** `follow`: the focus is still at the button, so it goes on to the first of the new ones. */
function MoreComments({ postId, cursor, onPart }: { postId: string; cursor: string; onPart: (part: CommentList, follow: boolean) => void }) {
  const { lang, t } = useI18n();
  const box = useRef<HTMLLIElement>(null);
  const [busy, setBusy] = useState(false);
  /** What the last try ended in. It stays while the next one runs: nothing moves under the finger. */
  const [problem, setProblem] = useState<ActProblem | null>(null);
  const [tries, setTries] = useState(0);
  /** For an answer that comes after the page was drawn again. */
  const now = useRef(onPart);
  useEffect(() => {
    now.current = onPart;
  });

  const ask = async () => {
    if (busy) return;
    setBusy(true);
    const answer = await askComments(postId, cursor, lang);
    setBusy(false);
    setTries((n) => n + 1);
    if ('key' in answer) return setProblem(answer);
    setProblem(null);
    now.current(answer, stillIn(box.current));
  };

  return (
    <li ref={box} className="flex flex-col items-center gap-2 py-1" data-testid="comments-more">
      <p role="alert" className="text-center text-small text-balance text-fg empty:absolute" data-testid="comments-more-problem">
        {/* The key makes it a new line each time, so it is said again. */}
        {problem && <span key={tries}>{actLine(problem, t)}</span>}
      </p>
      <Button
        variant={problem ? 'outline' : 'soft'}
        aria-disabled={busy || undefined}
        icon={busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : undefined}
        onClick={() => void ask()}
        data-testid="comments-more-button"
      >
        {problem ? t('common.action.retry') : t('posts.comments.more')}
      </Button>
      <p role="status" className="sr-only">
        {busy && t('posts.comments.loading')}
      </p>
    </li>
  );
}
