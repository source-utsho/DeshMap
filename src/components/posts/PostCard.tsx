// One post, on every screen that shows posts (docs/specs/network-3-posts, C21): who, when, for which
// page, the words, the photos and where they were taken, what the record says today, the likes and
// the comments. The words are a member's own and only ever text: nothing in them becomes a link.
//
// No hook and no client component in here but next/link: on `/` the first feed is server HTML, and
// the map's first JavaScript has no room for more (PLAN §2 q). What needs a tap comes in through
// the two slots, and only LivePost fills them with that. The menu's box and the row at the foot are there
// without them too, so the server's copy of a post and the living one take the same room.

import { Building, Hammer, HardHat, Heart, MapPin, MessageCircle, UserRound, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { formatDateTime } from '@/lib/format';
import type { Lang, Translator } from '@/lib/i18n';
import { postPath, postPhotoPath } from '@/lib/posts/paths';
import type { PageKind, PageRef, PostItem, PostPhotoView } from '@/lib/posts/types';
import { RecordStrip } from './RecordStrip';

export interface PostCardProps {
  post: PostItem;
  lang: Lang;
  /** Knows the words of the namespace `posts`. */
  t: Translator;
  /** The page it is drawn on: a post for that page does not name it again. */
  here?: PageRef;
  /** What the reader has to do with its page, under that page's name: "You follow" in the feed. */
  note?: ReactNode;
  /** The button at its top corner; what it opens hangs from the same box. */
  menu?: ReactNode;
  /** In place of the plain counts at its foot, 44 px high. */
  actions?: ReactNode;
  /** At its own address: its name is the heading of the page, its photos are large, and under the strip stands what a record can say. */
  whole?: boolean;
}

const PAGE_ICONS: Record<PageKind, LucideIcon> = { work: Hammer, place: MapPin, office: Building, firm: HardHat };

export function PostCard({ post, lang, t, here, note, menu, actions, whole = false }: PostCardProps) {
  const name = post.name ?? t('posts.nobody');
  const Heading = whole ? 'h1' : 'h3';
  // Its page is named away from that page, and wherever the page is no longer there.
  const named = here?.kind !== post.page.kind || here.id !== post.page.id || post.page.gone;
  return (
    <article aria-label={t('posts.by', { name })} className="scroll-mt-20 rounded-card border border-line bg-surface px-4 pt-4 pb-1.5" data-testid="post-card" data-post={post.id}>
      <header className="flex items-start gap-2.5">
        <Mark name={post.name} mark={post.mark} />
        <div className="min-w-0 flex-1">
          <Heading className="own-words text-body leading-6 font-semibold text-fg" data-testid="post-name">
            {name}
          </Heading>
          <time dateTime={post.at} className="block text-caption text-muted" data-testid="post-time">
            {formatDateTime(post.at, lang)}
          </time>
        </div>
        <div className="relative -mt-1.5 -mr-2 size-11 flex-none">{menu}</div>
      </header>

      {named && <PageName post={post} lang={lang} t={t} />}
      {note && <div className="mb-2">{note}</div>}

      {/* A post may be photos alone (C3). */}
      {post.body && (
        <p className={cn('own-words text-body whitespace-pre-line text-fg', named ? 'mt-1' : 'mt-2.5')} data-testid="post-body">
          {post.body}
        </p>
      )}

      {post.photos.length > 0 && (whole ? <LargePhotos post={post} name={name} lang={lang} t={t} /> : <Photos post={post} name={name} lang={lang} t={t} />)}

      <div className="mt-3">
        {post.strip ? (
          <>
            <RecordStrip strip={post.strip} lang={lang} t={t} />
            {whole && (
              <p className="mt-2 text-small text-pretty text-muted" data-testid="post-strip-line">
                {t('posts.strip.says')}
              </p>
            )}
          </>
        ) : (
          post.page.gone && (
            <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-small text-muted" data-testid="post-page-gone">
              {t('posts.gone')}
            </p>
          )
        )}
      </div>

      <div className="mt-0.5 flex min-h-11 flex-wrap items-center gap-x-5 text-small text-muted" data-testid="post-counts">
        {actions || (
          <>
            <Likes n={post.likes} t={t} />
            <span className="inline-flex items-center gap-1.5" data-testid="post-comments">
              <CommentsWords n={post.comments} none={t('posts.comments.none')} t={t} />
            </span>
          </>
        )}
      </div>
    </article>
  );
}

/* ───────────── who ───────────── */

/** The first letter or digit of a name; an emoji or a sign before it is passed over. */
export function initial(name: string): string {
  return (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? '').toUpperCase();
}

/**
 * A member's colour with the first letter of their name (C21): it tells two people of one name
 * apart, and is decoration to a screen reader. Someone who has left has no colour.
 */
export function Mark({ name, mark }: { name: string | null; mark: number | null }) {
  const plain = name === null || mark === null;
  return (
    <span
      aria-hidden
      data-testid="post-mark"
      data-mark={mark ?? undefined}
      className={cn('mt-0.5 flex size-10 flex-none items-center justify-center rounded-full text-title leading-none font-semibold select-none', plain ? 'bg-surface-2 text-muted' : 'text-surface')}
      style={plain ? undefined : { backgroundColor: `var(--mark-${mark})` }}
    >
      {plain ? <UserRound className="size-5" /> : initial(name)}
    </span>
  );
}

/* ───────────── for which page ───────────── */

/** The page a post is for, by its own name. One that has left the data has no address: the name it had is plain text (C30). */
export function PageName({ post, lang, t }: { post: PostItem; lang: Lang; t: Translator }) {
  const { page, strip } = post;
  const Icon = PAGE_ICONS[page.kind];
  const words = (
    <span className="flex min-w-0 items-start gap-1.5">
      <Icon aria-hidden className="mt-0.75 size-4 flex-none" />
      <span className="sr-only">{t('posts.about')} </span>
      <span className="clamp-3 min-w-0 [overflow-wrap:anywhere]">{lang === 'bn' ? page.titleBn : page.titleEn}</span>
    </span>
  );
  const box = 'mt-1 flex min-h-11 items-center py-1.5 text-small font-medium';
  return strip ? (
    <Link href={strip.href} className={cn(box, 'no-underline hover:underline')} data-testid="post-page">
      {words}
    </Link>
  ) : (
    <p className={cn(box, 'text-fg')} data-testid="post-page">
      {words}
    </p>
  );
}

/* ───────────── the photos ───────────── */

/** Where a photo was taken, as far as everybody may know (C12, C13); null when that place is no longer in the data. */
export function photoPlace(photo: PostPhotoView, lang: Lang, t: Translator): string | null {
  if (photo.atSite) return t('posts.photo.site');
  const place = lang === 'bn' ? photo.placeBn : photo.placeEn;
  return place === null ? null : t('posts.photo.place', { place });
}

/** What a screen reader calls a photo: whose it is and, of several, which. */
function photoName(i: number, of: number, name: string, t: Translator): string {
  return of === 1 ? t('posts.photo.alt', { name }) : t('posts.photo.alt.of', { n: i + 1, total: of, name });
}

/** One photo keeps its own shape, within reason; the first of three is wide, over the other two; the rest are square. */
function shape(photo: PostPhotoView, i: number, of: number): number {
  if (of === 1) return Math.min(16 / 9, Math.max(4 / 5, photo.thumbWidth / photo.thumbHeight));
  return of === 3 && i === 0 ? 16 / 9 : 1;
}

/**
 * The small copies (480 px at most, so the box is no wider); each opens the post's own address, where
 * they are large. One line says where all of them were taken, or each has its own.
 */
function Photos({ post, name, lang, t }: { post: PostItem; name: string; lang: Lang; t: Translator }) {
  const { photos } = post;
  const of = photos.length;
  const places = photos.map((photo) => photoPlace(photo, lang, t));
  const together = places.every((place) => place === places[0]);
  return (
    <div className="mt-3 max-w-md" data-testid="post-photos">
      <ul className="grid grid-cols-2 gap-2">
        {photos.map((photo, i) => (
          <li key={photo.id} className={cn('min-w-0', of % 2 === 1 && i === 0 && 'col-span-2')}>
            <Link href={postPath(post.id)} prefetch={false} className="relative block overflow-hidden rounded-xl bg-surface-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- already a sized WebP; the photo's address checks who may see it */}
              <img
                src={postPhotoPath(photo, 'thumb')}
                alt={[photoName(i, of, name, t), places[i]].filter(Boolean).join('. ')}
                width={photo.thumbWidth}
                height={photo.thumbHeight}
                loading="lazy"
                decoding="async"
                className="h-auto w-full object-cover text-caption text-muted"
                style={{ aspectRatio: shape(photo, i, of) }}
              />
              <Tag photo={photo} t={t} />
            </Link>
            {!together && places[i] && <Taken>{places[i]}</Taken>}
          </li>
        ))}
      </ul>
      {together && places[0] && <Taken>{places[0]}</Taken>}
    </div>
  );
}

/** The photos themselves, one under the other across the whole card, each with where it was taken. */
function LargePhotos({ post: { photos }, name, lang, t }: { post: PostItem; name: string; lang: Lang; t: Translator }) {
  return (
    <div className="-mx-4 mt-3 flex flex-col gap-3" data-testid="post-photos">
      {photos.map((photo, i) => {
        const place = photoPlace(photo, lang, t);
        return (
          <figure key={photo.id}>
            <div className="relative bg-surface-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- already a sized WebP; the photo's address checks who may see it */}
              <img
                src={postPhotoPath(photo, 'full')}
                alt={photoName(i, photos.length, name, t)}
                width={photo.width}
                height={photo.height}
                loading={i === 0 ? 'eager' : 'lazy'}
                decoding="async"
                className="h-auto w-full text-caption text-muted"
              />
              <Tag photo={photo} t={t} />
            </div>
            {place && (
              <figcaption className="px-4">
                <Taken>{place}</Taken>
              </figcaption>
            )}
          </figure>
        );
      })}
    </div>
  );
}

/** "Before the work", over the photo's corner. */
function Tag({ photo: { tag }, t }: { photo: PostPhotoView; t: Translator }) {
  return tag && <span className="absolute bottom-1.5 left-1.5 rounded-full bg-fg/80 px-2 py-0.5 text-caption font-medium text-bg">{t(`posts.photo.${tag}`)}</span>;
}

function Taken({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1.5 text-caption break-words text-muted" data-testid="post-photo-place">
      {children}
    </p>
  );
}

/* ───────────── the counts ───────────── */

/** The likes, from 1 (C32). */
export function Likes({ n, t }: { n: number; t: Translator }) {
  if (n < 1) return null;
  return (
    <span className="inline-flex items-center gap-1.5" data-testid="post-likes">
      <Heart aria-hidden className="size-4 flex-none" />
      {t('posts.likes', { n })}
    </span>
  );
}

/** How many comments there are; `none` is what stands there while there are none. */
export function CommentsWords({ n, none, t }: { n: number; none: string; t: Translator }) {
  return (
    <>
      <MessageCircle aria-hidden className="size-4 flex-none" />
      {n > 0 ? t('posts.comments', { n }) : none}
    </>
  );
}
