# net3 card 7: the post sheet, words only

Card `docs/specs/network-3-posts/cards/07-post-sheet.md`, branch `net3-c7-post-sheet` from `net3-step`. A member can write a post and
publish it. All behind `postsLive()`. No migration, no new dependency. One new address: `GET /api/auth/account`.

## Names the next cards use

| Name | One line |
|---|---|
| `PostDraft` `components/posts/post-draft.ts` | the words, the key, the sending and what came of it, in one place that is no part of the screen: `get`, `subscribe`, `write`, `send(page)`. **9b:** photos belong in it: put them into the `post` that `send` makes, and the key follows them too; "Post" then need not wait for words |
| `PostSheet.tsx`, the comment "The photos stand here" | the slot, between the words and the lines. Nothing is built for photos |
| `<PostSheetLazy page title draft? onDraft onSignIn onClose>` | the frame, at once; the sheet's code comes into it. **10:** a `draft` made beforehand (`await import('./post-draft')`) opens it with what is in it. `page` is a real page: "from here" has no `id`, so the type grows with you |
| `PostButton` `page: { kind, id, name }` | the page's name as its header gives it. **13b:** the sheet needs a `page`; the chooser comes before it |
| `<PostsSection posts name?>` | with the page's `name` it puts "Post" beside the title (this was the slot `action`) |
| `useMemberAction(…).signIn` | for a member whom the server no longer knows (401), after your sheet has closed: the page is drawn for a visitor, the Join sheet opens, and the action goes on. **14, 18:** use it for your 401 |
| `askName()`, `takeName()` `my-name.ts` | the member's own name, asked on pointer-down, taken once by a sheet. 401: signed out |

## Checks and what proves them

- **C4** `net3-post-sheet` "a member reads where…", bn and en: every line is in view at 360×740 before a word is typed; neither the sheet's code nor the name comes with the page.
- **C5** the same test: another browser without an account reads the words as typed (`<b>`, a web address: letters only). "“Post” stands on each kind of page"; "a post that not everybody can see is not said to be live".
- **C6** "each answer has its line…", "the answer is lost on its way" (the server had made it: one post), "closed by mistake", "closed while the post is on its way", "signed out meanwhile" (by code), "…on Facebook leaves the page". The rules alone: `post-draft.test.ts` (34).
- **C8, C20** the member's real limit and block; an empty page offers "Post". `net3-layout`: four screens more.
- 34 mistakes made on purpose (21 by unit tests, 13 in the browser), each fails a test. Five did not at first; those tests look closer now.

## Decided here, not in the plan

- **On a work's page "Post" stands once**, in "Have you seen this work yourself?", right above the section. On the other three it stands beside the title.
- **The key stays until the server says that the post is there.** The brief drops it at any answer. But 401, 403 and the address's 429 come before the server looks the key up: after a lost answer and such a refusal, a new key would post twice. Nothing is ever sent without a tap.
- **The words live in the button** while the page stays open. What waits in `sessionStorage` besides: see "Changed after the review".
- **Signed out:** "Sign in" takes the place of "Post". It asks the server first: whoever signed in again in another tab just goes on.
- **The name is asked for again when the member comes back to the tab**: else a post could go out under another name than the one on the sheet.
- **No answer for 30 seconds counts as none**, so that nobody is stuck at "Posting…".
- After "Posted" the sheet's title says so. "See your post" takes the place of the sheet's history entry.
- **A refresh waits until the sheet's step back is over** (`close(then)`, `onSent`): Next throws away one that is on its way when the browser goes back. The frame knows its own entry without the mark, which a late refresh wipes.
- The second tap of a double tap does nothing anywhere in the sheet. "Rules for posts" opens in a tab of its own, or the words would be lost.
- 300 letters can be more signs than a post holds (family emoji): a line says so.
- **Outside the card's list:** `ContributeEntry` (`name`), `intent.ts` (`tab`, `Store` exported), `styleguide`, `member-action.tsx` (`signIn`), `net3-pages.spec.ts` (it said that "Post" comes with this card).

## What I saw (360×740, bn and en; also dark, 1280 px, and the keyboard's height set by hand)

- **Empty:** the page, the box, "everybody sees it" with the name, the line on private details, the rules; "Post" is pale.
- **Too long:** the count and the box's edge are red, "1 letter too many" stands right above the pale button. The box grows, and the three lines go out of sight below it.
- **Failed:** the line stands above "Try again", the words are there. **Sent:** a small sheet, "See your post", "Close". Until it closes, the dimmed page behind still says "No posts on this page yet."

## Not done, or in doubt

- `/post-rules` leads nowhere until card 30.
- PLAN §4 does not list `GET /api/auth/account` yet: `{ displayName }`, 401 `signed_out`, 404 while posts are off, no limit of its own (as `GET /api/auth/ways`).
- A lost answer and then changed words can make two posts: the first may have arrived. The member sees both and can delete one.
- Size, by esbuild, not by a build: a page's first JavaScript grows by 1.1 kB (3.1 to 4.2, gzip); the sheet is 6.4 kB on a tap, with the words of `compose` in both languages.
- `net3-layout` "older posts that did not come" (card 5a's screen, bn) failed once, in a run during which I wrote a file into the worktree. It has passed in every
  run since; the cause is not proven.
- Not run: a production build, the whole e2e suite, a real phone's keyboard.

**Reviewer, first:** `send` and `ask` in `post-draft.ts`; then `signIn` in `member-action.tsx` with "signed out meanwhile".

## Changed after the review, by the lead

- **What is kept in the tab** (`src/lib/posts/kept-words.ts`): the page, the words, the member's name, and the last try with its key; from the tap on
  "Post" until the post is there, for 30 minutes at most. So a page that is loaded again, left by a link or killed in the middle of "Posting…" loses
  nothing and posts nothing twice. Never a photo or a position. Words come back only to the page they are for, and only to the member whose name they
  carry (`PostDraft.readBy`, once the name is known); gone when they are posted, taken out by hand, or at "Sign out". Only the way to Facebook leaves
  the name out: they are then for whoever comes back signed in.
- **Back in this tab** the name counts as unknown until the server has said it again: no name stands there, "Post" waits, and without an answer it is
  "Try again". "You are signed out" goes by itself once a name is there.
- **A sheet closed on its way**: "tap Post again" is said only where that can help; else the real reason (blocked, page gone, a limit).
- **"See your post"** no longer refreshes: that held up the step back for 4 to 5 seconds. The post's own page asks for the page behind when it is left.
- **The tab knows what was made and deleted in it** (`list.ts`: `keepMade`, `useMade`, `drawnWith`). While the page is older than that, it does not say
  that it has no posts. The page behind is asked for when the post's own page is left; under another open sheet the refresh waits until that one is closed.
- **One rule for the name** (`reader.ts`, `useReader`), for this sheet and card 14's box.
- **After "Delete"** every saved page of this phone that shows the post is forgotten, and the one on screen saved again (`forgetSavedWith`).

**After the review of cards 9a and 9b:** the words kept in the tab carry the member's tag, not the name (two people can choose one name), and whether there
were photos. A lost answer is followed up with the same key whatever has changed since: 109b.
