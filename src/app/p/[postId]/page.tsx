// /p/[postId] — one post, all of it (docs/specs/network-3-posts, C23, C28, C30, C36): the address
// that "Share" gives and nobody can guess. A post hidden from everybody, or removed, is one line and
// nothing else. One that waits for a moderator, or that is not there, is not found. Its author still
// reads here what waits or is hidden.
//
// What a chat has shown of a shared address cannot be hidden again. So its name and its card are
// those of the page the post is for, never the member's name or words; and no search engine keeps it.
// No loading.tsx above this page: notFound() must answer 404 (docs/ARCHITECTURE.md "Request flow").

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Comments } from '@/components/posts/Comments';
import { OpenPost } from '@/components/posts/OpenPost';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { shareMetadata } from '@/components/share/metadata';
import { PageFrame } from '@/components/shell/PageFrame';
import { currentAccount } from '@/lib/auth/session';
import { getT } from '@/lib/i18n/server';
import { commentsOf } from '@/lib/posts/comments';
import { postAt } from '@/lib/posts/items';
import { postPath } from '@/lib/posts/paths';

type Props = { params: Promise<{ postId: string }> };

/** Read once: the page and its metadata speak of the post in the same state. */
const readPost = cache(async (postId: string) => postAt(postId, await getT()));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { postId } = await params;
  const { lang, t } = await getT();
  const post = await readPost(postId);
  const robots = { index: false, follow: false };
  if (post === null) return { title: t('common.notFound.title'), robots };
  // Of what is not everybody's to read nothing is said here, to its author neither.
  if (typeof post === 'string' || post.state !== 'public') return { title: t('posts.address.closed'), robots };

  const { kind, id, gone, titleBn, titleEn } = post.page;
  const title = lang === 'bn' ? titleBn : titleEn;
  const description = t('posts.intro');
  const meta = shareMetadata({ kind, id, title, description, path: postPath(post.id), lang, siteName: t('common.app.name') });
  return {
    ...meta,
    title: t('posts.address.title', { page: title }),
    robots,
    // A page that has left the data has no card any more (C30).
    ...(gone && { openGraph: { ...meta.openGraph, images: [] }, twitter: { card: 'summary', title, description } }),
  };
}

export default async function PostPage({ params }: Props) {
  const { postId } = await params;
  const { t } = await getT();
  const post = await readPost(postId);
  if (post === null) notFound();
  if (typeof post === 'string') {
    return (
      <PageFrame>
        <h1 className="text-title font-semibold text-fg" data-testid="post-closed">
          {t(`posts.${post}`)}
        </h1>
      </PageFrame>
    );
  }
  // Who reads is in no page, only that they are a member (docs/specs/network-3-posts/cards/00-build.md, 16).
  const viewer = await currentAccount();
  const member = viewer !== null;
  const comments = post.state === 'public' ? await commentsOf(post.id, { viewer }) : null;
  return (
    <PageFrame mapPlaceId={post.page.kind === 'place' && !post.page.gone ? post.page.id : undefined}>
      <ClientMessages namespaces={['posts']}>
        <OpenPost post={post} member={member}>
          {/* A post hidden since it was read has none: the next request says so. */}
          {comments !== null && comments !== 'not_there' && <Comments post={post} first={comments} member={member} />}
        </OpenPost>
      </ClientMessages>
    </PageFrame>
  );
}
