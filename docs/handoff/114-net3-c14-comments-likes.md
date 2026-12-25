# net3 card 14: comments on a post, and likes

Card `docs/specs/network-3-posts/cards/14-comments-likes.md`, branch `net3-c14-comments-likes` from `net3-step`, card 7 merged in.
All behind `postsLive()`. No migration, no new dependency. New addresses: `GET, POST /api/posts/[postId]/comments`,
`DELETE /api/comments/[commentId]`, `POST /api/posts/[postId]/like`.

## Names the next cards use

| Name | One line |
|---|---|
| `LivePost`, `OpenPost`: `member`, required | the reader is signed in, never who. **13:** pass it, and the heart and the way to the comments stand in the feed. It brings 7.0 kB (gzip, by esbuild; 3.6 before) and `/` has 0.68 KB left: load it as a part of its own |
| `PostView.readAt`, required | when the server read this copy, in ms. **Every hand-made post in a test needs one** (`0` will do) |
| `keepCounts`, `countsOf`, `useCounts` `components/posts/list.ts` | the newest likes and comments this tab knows of a post: an older copy (Back, a kept list, an answer on its way) never wins |
| `lib/posts/comments.ts`, `lib/posts/likes.ts` | one transaction each, locks as in `store.ts`: account, limits, post, then the comment or the like |
| `writeOr`, `holdMember`, `NotMade` `lib/posts/store.ts` | the frame of one member's write, taken out of `createPost`, which does what it did. **17** can use it |
| `POST …/comments` `{ comment, state, comments, readAt }` · `DELETE` 200 `{ comments, readAt }` · `POST …/like` `{ liked, likes, readAt }` | **29:** a comment under a hold is answered with its `state`; the box says "live for everyone" whatever it is |
| `Comment` in `Comments.tsx` | **18:** its menu goes beside "Delete"; a hidden comment is left out and not counted until your line stands in its place |
| Limits, for **33** | `comments:acct:day` (the owner's setting, days of Dhaka), `comments:acct:delete` (100 an hour, my number), `comments:ip`, `likes:acct` (300 an hour), `likes:ip` |
| `atOneMoment` `src/test/at-one-moment.ts` | requests that meet at one lock, in a test; of one member at most two at once (the pool lets no third wait) |

## Checks and what proves them

- **C31** `comments.int.test.ts` (18): 300 and 301 letters, oldest first, 50 at a time and ten deep, sealed; one comment for one key, also at one moment;
  100 a day; the post deleted or hidden, the member blocked at the same moment. `net3-comments-likes`, bn and en: live at once for somebody
  without an account, words only ever text, the count, "More comments" after a lost answer, "Delete" with its second step and where the focus goes.
- **C32** `likes.int.test.ts` (9): one a member, counted by what changed, two members and one member at one moment. In the browser: the heart is ahead of the
  server and goes back with a line; a double tap is one tap; list, address and Back say one number; who liked stands in no page, list, feed or answer, for the author neither.
- **C1** `net3-join-action`, 12 cases more: by code and by Facebook exactly one like, and none taken back; by code also on an older post far down the list; a shared link with `do=like` or `do=comment` does nothing;
  "Post", Back, Forward, the heart: the sheet's address says `do=like…`; signed out meanwhile, for the heart and for the box.
- **C7, C8, C33, C72, C73** the int tests; `net3-requests` (4 addresses); `net3-no-bulk` (it knew posts only); `net3-layout` (3 screens).
- 32 mistakes made on purpose, one at a time: 19 on the server and in the plain helpers, 13 in the browser. Each fails a named test. One did not at first ("Delete" left the comment
  standing, and the page came back too soon to see it): that test holds the page back now. One more changed nothing, a memory of deleted comments: I took it out.

## Decided here, not in the plan

- **The newest copy wins (`readAt`).** Remembering only "the last like given here" would have beaten newer counts from the server.
- **Signed out meanwhile:** `useMemberAction(…).signIn` of card 7, not a way of my own (the lead left it open): it opens the sheet only when the page is back, so no refresh lands under
  it. A like that was to be *taken back* does not go on after signing in: it may be somebody else who signs in.
- **The heart's name stays the same** ("Like this post, 3 likes") and `aria-pressed` says the rest; it is filled when on.
- **A comment just written stays the same element** when the server's list takes it over (one list, one key): before, an open "Delete" question closed by itself.
- **The box asks for the member's name** as it opens and on coming back to the tab. Its `readName` is `PostSheet`'s a second time: that file was out of bounds.
- A post that waits or is hidden shows its author plain counts: no heart, no comments, no box; its comments' address answers 404.
- Comments end at the oldest 500, with a line; a later one can be written but not read there.
- **Outside the card's list:** `store.ts` (above), `read.ts` (`packKey`, `continueFrom`, `readAt`), `limits.ts`, `net3-no-bulk`. In `net3-layout` the post at its own address has a work of
  its own now: its photos went while "the ways in" looked at the same page (404).
- The words are mine, but for SPEC's: please read `posts` and `compose` under "card 14".

## Not done, or in doubt

- **A heart below the newest 20 posts of a page:** mended after the review, see the end.
- **Signed out in the box and back in by Facebook,** the words are gone with the page (card 7 keeps a post's words for that).
- **13b:** on `/`, `JoinButton` and `JoinReturn` still take `#join=` out of the address first (card 6's note).
- "Delete" on a comment when signed out leads to `/me`, as for a post.
- **Next:** a tap on a link waits for a `router.refresh()` that is still on its way (both fetch the shared layout). So it does after a comment is sent or deleted, as everywhere here.
- The map's sheets (card 16) draw posts without scripts: a plain count there, no heart, until the server draws them again.
- Not run: a production build, the whole e2e suite, a real phone, a screen reader.

**Reviewer, first:** `createComment` and `setLike` with their "at one moment" tests; then `want` in `LikeButton.tsx`; then `keepCounts` with "a like and its number outlive an older answer".

## Changed after the review, by the lead

- **A tap whose button is not on the page that Facebook brings back** (`member-action.tsx`, `without`): after 2 seconds (`SEEKS_MS`; a heart may be drawn later
  than the others) any button of the page opens the Join sheet, so a new account always reaches its name step; and a like is given at the post's own
  address, `/p/<id>`, where its reader sees it. While the post is on the page and only its heart is still to come, it is waited for. `Part.join` takes
  what goes on afterwards (`then`) and there is a `Part.go`. A post hidden between the tap and the way back has no button at its own address: that page
  says that it is hidden, and nothing more happens. **18:** `report.…` needs the same way out if its row is not on the page.
- **A late answer takes the focus from nobody** (`stillIn` in `list.ts`): "More comments" and "Delete" move it on only from where they were tapped.
  The box somebody is writing in is brought back into sight when fifty more comments come in above it.
- **The box sends nothing before the name stands in it** (`reader.ts`): back in the tab the name is unknown until the server has said it again; without
  an answer the button is "Try again". The words for that are the post sheet's.
- "You are signed out" under a heart goes once the page is drawn for a member; its line is on the page beforehand, for screen readers.
- **At "Sign out"** the tab forgets the lists and hearts it knew (`forgetReader`); a deleted comment goes from the phone's saved pages too.
- Two tests more hold `readAt` to the moment before the look (`src/test/slowed.ts`).
- **Left as they are:** comments beyond the 500th can be written but not read; those loaded beyond the first 50 are not read again after signing in; a
  server whose clock is set back can make a heart go back until the next drawing; an account's deletion leaves its likes in the counts (**32**, C64).

**After the review of cards 9a and 9b:** a comment says whose it is as a post does (`x-deshmap-member`, 109b). Where another member is signed in by then, in
another window, it is refused, the box says so and shows the name that is signed in now; the words stay.
