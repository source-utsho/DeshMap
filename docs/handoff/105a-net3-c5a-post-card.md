# net3 card 5a: the post card and the four pages

Card `docs/specs/network-3-posts/cards/05a-post-card-pages.md`, branch `net3-c5a-post-card` from `net3-step`. Work, place, office
and firm pages have a "Posts" section, behind `postsLive()`. No new address, no migration, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `postItems(views, { lang, t })`, `postItemList(list, …)` `src/lib/posts/items.ts` | `PostView` with its strip: `PostItem`. `GET /api/posts/page` answers these |
| `pagePosts(page, …)` same file | what a page needs for its section, with `member` (the reader is one); null while posts are off or cannot be read |
| `postPath(id)`, `postPhotoPath(photo, 'thumb' \| 'full')` `src/lib/posts/paths.ts` | `/p/<id>`, and a photo's address |
| `<PostCard post lang t here? menu? actions?>` `src/components/posts/PostCard.tsx` | server HTML, no hook. `here`: the page it stands on. **13a:** on `/` use this one |
| `<LivePost post here? onGone>` | the same with menu and counts: every screen where scripts run. **14:** the heart goes in its `actions` |
| `<PostMenu>` | rows are `SHARE_ROW` buttons, a further step is a `Step`. **Reports, block:** add rows here |
| `<PostsSection posts action? className?>`, `postsLink(posts)` | **7:** card 6's `PostButton` goes in `action`, beside the title. After posting, `router.refresh()` puts the new post on top |
| `Mark`, `Likes`, `CommentsWords`, `photoPlace`, `initial` in `PostCard.tsx` | **5b, 14:** the same mark for comments |
| `sharedAddress(origin, path, lang)` `components/share/links.ts`, `<ShareWays>`, `phoneShare` | **5b:** share any address; `ShareButton` uses them too |

Client parts need `<ClientMessages namespaces={['posts']}>` around them. The name is an `h3`: 5b may want another level.

## Checks and what proves them

- **C19** `net3-pages` "each kind of page…": both lines, bn and en, and the old ones on work and place. The header tests of `net1-pages` pass with `E2E_POSTS=on` too.
- **C20** `net3-pages` "a page with no posts…": one line, no count, no sample. "Post" itself is card 7's.
- **C21** `net3-post-card` "a visitor reads…", "a member's new name…"; `PostCard.test.ts` (21); `marks.test.ts`: 4.5:1 in both themes.
- **C29** `src/lib/posts/neutral.test.ts`: every key and word of `posts`, every field and test id of `components/posts`.
- **C33** every test in `net3-post-card` reads without an account but those that delete.
- Also: C7 (delete, its focus, each line that can go wrong), C18 ("Older", the end at 200), C28 ("Share"). `net3-layout`: 6 screens in two languages.
- 30 mistakes made on purpose, one at a time: each fails a test. Two did not at first: one test is stricter now, the other showed a real
  fault (the button for older posts moved under the finger while it tried again), mended.

## Decided here, not in the plan

- **A page drawn again keeps the older posts that were loaded** (the brief says: start again, as `WorkList`). Otherwise "Delete" far down
  throws the reader to the top and the next post, which gets the focus, is gone.
- After "Delete" a quiet line stands in the post's place. 404 says "no longer there" and the card goes. No line claims that nothing was deleted.
- The mark: first letter or digit of the name on one of eight colours; "A citizen" is grey. The time is the date and hour, not "2 h ago".
- "Share" gives the page's name, never the member's words: a preview in a chat cannot be taken back.
- Photos: at most 448 px wide together, as the small copy has 480; the place is said once when all share it. `/p/…` links are not prefetched.
- Every chip on a strip has the edge, not only "Tender closed". The strip's second line of facts no longer begins with a "·".
- When the posts cannot be read the page opens without the section, and the log says so.

## Changed after the review, by the lead

- **The list never starts again by itself.** A page drawn again (after a post, a deletion, signing in) reads the older posts again behind
  the drawing (`readAgain`, `list.ts`); two parts that do not meet are asked for again (`withOlder`) and never leave a hole.
- **Back** shows what was loaded, from the tab's memory (`keepList`). A screen that deletes a post another way calls `keepDeleted(id)`.
- `PagePosts.member` stands in place of `viewer`: who reads is in no page.
- `own-words` (`globals.css`) holds a name and words inside their box: letters piled up, a word without an end.
- `DELETE /api/posts/<id>` answers 403 `not_yours` when another member is signed in by now; the line says so. 404 stays "not there".
- After "Delete" the focus goes to the next post, else the one before, else the title. The line goes when the reader posts again.
- The header of the four pages is as it was: the "·" that goes when its line breaks (`fact-dot`) is on the strip alone.
- No answer says when a photo was taken. The phone forgets its copy of a post that is gone (`sw.js`).
- Left: when a refresh fails, Next loads the page anew (its top, without the line); a database that hangs holds the whole page.

## What I saw (360 px, light and dark, bn and en, long names and words, 0 to 4 photos)

Calm, and one family with the works lists. Mended after looking: photos too large on a wide screen, the page's name off its icon,
a narrow "Sign in" link, a last word alone on its line. An empty page has the title, the line that posts are people's own words, and one
line that there are none yet.

## Not done, or in doubt

- `/p/<id>` answers 404 until card 5b: the comments link, the photos and "Share" lead there.
- 500 letters with many line breaks make a tall card: there is no "read more" (the SPEC names none).
- "Sign in" in the delete line leads to `/me`; card 6's Join sheet could open there instead.
- Not run: a production build, the whole e2e suite. The section brings at most 8.4 kB gz to a page's scripts, the menu 3.6 kB on the first
  tap (measured with esbuild, the parts shared with the rest of the site counted in).

**Reviewer, first:** delete the 1st and the 23rd of 24 posts on a slow line; then `PostList.tsx` (`goOn`, `gone`, `focus`).
