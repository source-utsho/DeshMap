'use client';

// The feed pane (network step 1, SPEC A1–A2; PLAN §2d): with DESHMAP_NET_PAGES_FEED on, the
// rail's first pane holds two views, "Now" first and "All works", which is the stories pane exactly
// as it is with the switch off. Loaded lazily by Panes, with its own words: the namespaces `now` and
// `posts` (step 3: people's posts stand in "Now") are not sent with the map's first load.
//
// The props are final for step 1: `first` (the first Now page the server already rendered, C5) is
// taken now so that card need not change them.

import { useState } from 'react';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { JoinButton } from '@/components/join/JoinButton';
import { JoinReturn } from '@/components/join/JoinReturn';
import { MyPageLink } from '@/components/posts/MyPageLink';
import { PostButton } from '@/components/posts/PostButton';
import { StoriesPane } from '@/components/story/StoriesPane';
import { cn } from '@/components/ui/cn';
import { now as nowBn } from '@/lib/i18n/messages/bn/now';
import { posts as postsBn } from '@/lib/i18n/messages/bn/posts';
import { now as nowEn } from '@/lib/i18n/messages/en/now';
import { posts as postsEn } from '@/lib/i18n/messages/en/posts';
import type { HomeView } from '@/lib/map/home-view';
import type { Signup } from '@/lib/map/last-place';
import type { NowFirstData } from '@/lib/now/client';
import type { Posted } from './feed';
import { JoinLine } from './JoinLine';
import { NowView } from './NowView';

export interface FeedPaneProps {
  view: HomeView;
  first?: NowFirstData;
  /** Network step 2, only while DESHMAP_NET_SIGNUP is on: `join` shows the Join line (C6), `posts` people's posts and `me` the way to "My page" (step 3). */
  signup?: Signup;
  /** The pane is the one on screen. */
  active: boolean;
  onOpen: (recordId: string, queue: readonly string[]) => void;
  onClose: () => void;
}

/** The id Panes names its section by, so the pane reads as "Feed". */
export const FEED_LABEL_ID = 'feed-pane-label';

const WORDS = { bn: { now: nowBn, posts: postsBn }, en: { now: nowEn, posts: postsEn } };

export function FeedPane(props: FeedPaneProps) {
  const { lang } = useI18n();
  return (
    <I18nProvider lang={lang} messages={WORDS[lang]}>
      <Feed {...props} />
    </I18nProvider>
  );
}

type Tab = 'now' | 'all';

function Feed({ view, first, signup, active, onOpen, onClose }: FeedPaneProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('now');
  // All works loads the first time it is chosen, then stays, with its scroll, while Now is shown.
  const [seenAll, setSeenAll] = useState(false);
  // Signed in from the sheet: the Join line goes as the sheet closes (C17 item 2).
  const [joined, setJoined] = useState(false);
  const [posted, setPosted] = useState<Posted | null>(null);
  const posts = signup?.posts;
  const choose = (next: Tab) => {
    setTab(next);
    if (next === 'all') setSeenAll(true);
  };
  const tabs: Tab[] = ['now', 'all'];
  // One Join line, wherever the reader is: two buttons would both answer an address that comes back from Facebook.
  const joinLine = (bar: boolean) =>
    signup?.join &&
    !joined && (
      <JoinLine bar={bar} lead={t('now.join.lead')}>
        <JoinButton label={t('now.join.button')} className="flex-none px-4" onJoined={() => setJoined(true)} besidePost={!!posts} />
      </JoinLine>
    );
  const joinInNow = !!posts && tab === 'now';

  return (
    <div className="flex h-full flex-col" data-testid="feed-pane" data-tab={tab}>
      <span id={FEED_LABEL_ID} className="sr-only">
        {t('now.rail')}
      </span>
      <div className="flex-none border-b border-line bg-bg pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex max-w-[60rem] items-center gap-2 px-4">
          <div
            role="tablist"
            aria-label={t('now.tab.label')}
            className="flex min-w-0 flex-1 gap-1"
            data-testid="feed-tabs"
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              const next = tab === 'now' ? 'all' : 'now';
              choose(next);
              document.getElementById(`feed-tab-${next}`)?.focus();
            }}
          >
            {tabs.map((id) => {
              const on = tab === id;
              return (
                <button
                  key={id}
                  id={`feed-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`feed-panel-${id}`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => choose(id)}
                  className={cn(
                    'pressable relative inline-flex min-h-12 items-center px-3 text-body',
                    on ? 'font-semibold text-fg after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-full after:bg-accent' : 'text-muted hover:text-fg',
                  )}
                >
                  {t(`now.tab.${id}`)}
                </button>
              );
            })}
          </div>
          {posts && (
            // For the page the member chooses: this is no page of the record (C2). The list then begins with the post, or says where it is.
            <PostButton
              near={posts.near}
              member={posts.member}
              label={posts.label}
              lead={posts.lead}
              limits={posts.limits}
              variant="soft"
              className="min-h-11 flex-none px-4 text-small"
              onPosted={(id, page) => {
                setPosted({ id, page });
                choose('now');
              }}
            />
          )}
          {/* Its sign stands at the edge of the content, as the sheet's closing cross does: else the four do not fit at 360 px in Bangla. NowFirst draws it so too. */}
          {signup?.me && <MyPageLink t={t} news={signup.me.news} className="-mr-3 -ml-1" />}
        </div>
      </div>

      {/* A member back from Facebook (#join=done): no Join button here to read it (card C10b). */}
      {signup && !signup.join && <JoinReturn done={t('now.join.done')} besidePost={!!posts} />}
      {!joinInNow && joinLine(true)}

      <div id="feed-panel-now" role="tabpanel" aria-labelledby="feed-tab-now" hidden={tab !== 'now'} className="min-h-0 flex-1">
        <NowView view={view} first={first} posts={!!posts} member={!!posts?.member} posted={posted} join={joinInNow && joinLine(false)} onOpen={onOpen} onClose={onClose} />
      </div>
      <div id="feed-panel-all" role="tabpanel" aria-labelledby="feed-tab-all" hidden={tab !== 'all'} className="min-h-0 flex-1">
        {seenAll && <StoriesPane view={view} active={active && tab === 'all'} onOpen={onOpen} onClose={onClose} />}
      </div>
    </div>
  );
}
