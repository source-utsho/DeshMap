# net3 card 5b: the post's own address

Card `docs/specs/network-3-posts/cards/05b-post-address.md`, branch `net3-c5b-post-address` from `net3-step`. `/p/<id>` shows a post
whole, behind `postsLive()`. No migration, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `src/app/p/[postId]/page.tsx` | the page and its metadata; both read the post once (`readPost`) |
| `postAt(id, { lang, t })` `src/lib/posts/items.ts` | the post at an address for whoever reads: `PostItem`, `'hidden'`, `'removed'` or null. Off, or no id: null, and nothing is asked of the database |
| `<OpenPost post>children</OpenPost>` `src/components/posts/OpenPost.tsx` | **14: the comments are its `children`**, marked in the page. They stand under the card and go when the post is deleted |
| `whole` on `PostCard` and `LivePost` | at its own address: the name is the `h1`, large photos, the line under the strip, plain counts. **14:** in `LivePost` the `actions` are left out when `whole`; the heart goes in for both |
| `posts.hidden`, `posts.removed`, `posts.waiting`, `posts.onlyYou` | **15, 18:** the lines of a closed post, for "My page" too |

## Checks and what proves them

All in `e2e/net3-post-page.spec.ts` (15 tests, bn and en, 360×740), except where another file is named.

- **C23** "a post at its own address…": every word, photos 1600 px wide across the card, each with its place, the line of SPEC §5 right under
  the strip, the counts, the way to its page. `PostCard.test.ts` "at its own address, whole". Its comments are card 14's; until then their number.
- **C28** "“Share” gives the post's address…", from a work's page and from the address; "what a chat and a search engine get…": title, picture and
  card are the same as on the page itself, for a work, a place, an office and a firm; "one address says nothing of the next…".
- **C30** "a post for a page that has left the data…": the title it kept, "no longer in the record", no link, no line under a strip, no card.
- **C36** (the address only; reports are card 17's) "a post that waits, is hidden or is removed…": one line, and the HTML holds no word, name, page or
  photo; the author reads it with its photo and is told its state. Also a post hidden by the clock (C41).
- Not an id, or nobody's: 404 (`items.test.ts`: the database and the session are not asked).
- **C73** `noindex, nofollow` in every state: `src/app/p/[postId]/page.test.ts`. No browser test can prove it: their server has a preview key, and then
  the root layout says it of every page.
- `net3-photo-place`: `/p/<id>` holds no exact spot. `net3-layout`: 4 screens. `net3-off` had `/p/<id>` already, from card 1.
- 22 mistakes made on purpose, each fails a test. One did not at first (the `noindex` above).

## Decided here, not in the plan

- **After "Delete"** the page stays and says "Your post has been deleted.", with a button to the page it was on. That page takes the dead
  address's place in the history. On leaving, the page one comes back to is asked for again; until that answer is there, on a slow line, Back
  shows the list as it was drawn before, the deleted post in it.
- **A chat's third line** (`og:description`) is the line of SPEC §5, "Posts are people's own words…": the card shows official figures, so it says
  that the link is a post. The browser's tab says "Post: <page>", the card's title is the page's name alone.
- For the author too the metadata of a waiting or hidden post says only "Post".
- No "Share" in the menu of a waiting or hidden post: the address would tell others nothing.
- To its author: "This post is waiting for a moderator to look." and "Only you and the moderator can see it now." are my words; SPEC §5 has none.
- `ShareButton` was left as it is: since card 5a the menu shares any address with `sharedAddress`, and nothing else needs a `path`.
- Hidden and removed posts answer 200 with their line; there is no "gone" status in between.

## What I saw (360 px, light and dark, bn and en; 1200 px)

Calm; the same card as in the lists. A tall photo is 850 px high on a wide screen: "full width" was taken at its word.

## Not done, or in doubt

- **A phone that has read a post keeps its page for reading offline, also after the post was deleted**: `public/sw.js` replaces a saved page when a new
  one arrives, but an answer of 404 leaves the old copy, until 40 newer pages push it out. A hidden or removed post is replaced by its line. This is so
  for every page of the site; forgetting a page on 404 is a change of two lines in `sw.js`, which is not this card's.
- Not run: a production build, the whole e2e suite.

**Reviewer, first:** open a post from a work's page, delete it, go Back; then a hidden post as its author, a visitor and another member.
