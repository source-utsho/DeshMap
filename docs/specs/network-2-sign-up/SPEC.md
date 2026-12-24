# Network step 2: sign-up

Spec of 25 Dec 2026. Stage 1 of `docs/FACTORY.md` section 0. No code exists for it yet.

## 1. Goal

A person makes a DeshMap account in under a minute, in whichever of three ways they have at hand:
an email address, a Bangladesh mobile number, or Facebook. Any one is enough. They choose the name
people will see and the area they care about. They are trusted with as little as possible: DeshMap
does not keep the email, the number or the Facebook identity, only a scrambled mark of it.

This is the second of six steps of the DeshMap network. Posting comes in step 3; this step makes
the people who will post.

## 2. Rulings it rests on (owner)

| Ruling | Words or pick |
|---|---|
| Sign-up | "SIGN UP EMAIL+NUMBER+FACEBOOK", then picked "Any one is enough" (24 Dec 2026, ruling 17) |
| Public name | "A chosen name". The phone number is never shown (ruling 14) |
| The rule that changes | `docs/SPEC.md` §8 says "no phone, no e-mail, no password". Confirmed for reversal: "YES ON SIX RULINGS REVERSE" (24 Dec 2026, evening) |
| Text-code limit | "DECIDE LATER": this step ships with a low stop the owner can raise |
| Go | "go for step 2 , dont worry about the cost, do whatever needed" (25 Dec 2026) |
| Way of building | spec, plan, then cards by builder and reviewer (`docs/FACTORY.md`) |

Where the owner had not ruled, section 9 lists what this spec decided. Each can be changed.

## 3. What a person can do after this step

1. **Rahima follows two pages and wants them on her other phone.** She taps "Join DeshMap", types
   her mobile number, gets a 6-digit code by text, and types it (on Android it fills itself in).
   She picks the name "রহিমা, কাপাসিয়া" and her upazila. Her follows are now her account's.
2. **Karim has no number he wants to give.** He uses his email instead. The code comes by mail.
3. **Shanta opens a DeshMap link inside Facebook.** One tap on "Continue with Facebook", one
   confirmation on Facebook's own screen, and she is back, choosing her name.
4. **Rahima opens DeshMap on a new phone,** types the same number and the new code, and finds her
   name, her area and her follows. There is no password to remember.
5. **She opens DeshMap the next day.** The map opens on her upazila, and so does the feed.
6. **Karim wants out.** He deletes his account from his account page and is told what goes and
   what stays.

## 4. Acceptance checks

Each check is tested on a phone screen of 360×740, in Bangla and in English.

### Joining and coming back

| Id | Check |
|---|---|
| B1 | One sheet serves joining and signing in; nobody is asked which of the two they want. It offers the ways that are set up on this server, in this order: mobile number, email, Facebook. Under them, "Sign in with a passkey" as today. A way that is not set up is not shown. |
| B2 | The sheet opens over the screen the person is on (the feed, the Following page, the account page) and returns them there, signed in, when it is done. |
| B3 | **Email.** The person types an address; DeshMap sends a 6-digit code to it; the person types the code. A right code signs them in to the account of that address, or starts a new one. |
| B4 | **Mobile number.** The same with a text message. Only Bangladesh mobile numbers are accepted (`01XXXXXXXXX`, with or without `+88`). On Android Chrome the code from the text fills in by itself. |
| B5 | **Facebook.** "Continue with Facebook" goes to Facebook's own screen and comes back signed in. DeshMap asks Facebook for nothing but the person's identity for this app: no email, no friends, no posting right. A person who says no on Facebook's screen comes back to the sheet with one plain line, not an error page. |
| B6 | A new account asks two things before it is done: the public name (B13) and the area (B15). The area can be skipped; the name cannot. |
| B7 | A person signing in on another device with any way of their account finds the same name, area and follows. Follows made on the device before signing in become the account's (as today for passkeys). |
| B8 | After a new account is made, the person is offered a passkey once, as the fastest way back in. It can be skipped and added later. |

### Codes

| Id | Check |
|---|---|
| B9 | A code has 6 digits, works once, and stops working after 10 minutes or after 5 wrong tries. Asking for a new code ends the old one. A new code can be asked for after 60 seconds. |
| B10 | The answer to "send me a code" is the same whether or not the address or number has an account. Nothing on any screen or in any answer says whether somebody else's email or number is on DeshMap. |
| B11 | Limits hold: for one address or number, 3 codes in 15 minutes and 8 in a day; for one network address, 10 code requests in an hour; and a daily stop for the whole site, set by the owner, for texts (starts at 200) and for emails (starts at 2,000). When a stop is reached the way says it is not available now and names the ways that are. |
| B12 | The text message is one message long, in English letters, says the code is for DeshMap and that DeshMap never asks for it by phone. The email says the same in Bangla and English. Neither contains a link that signs anyone in. |

### Name and area

| Id | Check |
|---|---|
| B13 | The public name is 2 to 40 letters, chosen by the person, changeable later on the account page. Two people may have the same name. A name that claims to be DeshMap itself ("DeshMap", "দেশম্যাপ", "DeshMap AI", "moderator" and close forms) is refused with a plain line. |
| B14 | Until step 3 the name is seen only by the person and the moderator, as today. The sheet says the name will stand beside what they post. |
| B15 | The area is a place the person chooses: the place on their map is offered first, and any district, upazila, union, city or municipality can be searched. The sheet says DeshMap does not take their position. Choosing an area follows it (it shows on the Following page and can be unfollowed). |
| B16 | A signed-in person with an area who opens DeshMap without a place in the address sees the map on that area, and the feed for it. An address that names a place is always obeyed. "Whole country" stays one tap away. |

### The account page

| Id | Check |
|---|---|
| B17 | The account page shows the name, the area, and the ways this account can sign in: each email as `r•••@gmail.com`, each number as `01•••••••89`, Facebook as "connected", and the passkeys. The full email, number or Facebook identity is never shown again, to anybody. |
| B18 | The person can add a way (with a code, or Facebook's screen) and remove a way. The last way cannot be removed. Adding an email, number or Facebook identity that already belongs to another account is refused with: sign in with it instead. |
| B19 | **Delete my account.** After one confirmation that says what happens: the account, its ways to sign in, its sessions, its follows and its area are deleted at once; what it sent and is still waiting is withdrawn; photos and reports already approved stay, with nothing that links them to the person. |
| B20 | A person the moderator has blocked cannot come back by signing up again with the same email, number or Facebook identity, also after deleting the account. |

### What DeshMap keeps

| Id | Check |
|---|---|
| B21 | The database holds no email address, no phone number and no Facebook identity or name. It holds a keyed mark of each (useless without a secret that is not in the database) and the masked form of B17. A copy of the database signs nobody in and names nobody. |
| B22 | Nothing from Facebook is stored except that mark: no name, no picture, no access token. |
| B23 | The moderator's console shows no email, number or Facebook identity. It shows, for today and in total, how many accounts were made by each way, and how many codes were sent against each daily stop. |
| B24 | The Privacy page and the Terms page say, in plain words, what is asked, what is kept, what is never shown, and how to delete an account. A section of the Privacy page can be linked to directly as the deletion instructions Facebook asks for. |

### For every card

| Id | Check |
|---|---|
| B25 | Every string exists in Bangla and English. No sideways scrolling at 360 px. Every button is at least 44 px. Code fields open the number keyboard. |
| B26 | With the switch off, the site behaves exactly as before this step: the existing tests pass unchanged, and the new addresses answer "not found". |
| B27 | The first screen stays within its size budget: the sheet's script is loaded only when the sheet is opened. |
| B28 | Every address that sends a code, checks a code or changes an account refuses requests from other sites, and is limited per network address. Wrong codes are counted on the server. A code is never written to a log. |
| B29 | A passkey account made before this step works as before, and can add an email, a number or Facebook. |

## 5. Words on screen that are part of a rule

| Where | বাংলা | English |
|---|---|---|
| Sheet, title | DeshMap-এ যোগ দিন | Join DeshMap |
| Sheet, under the title | মোবাইল নম্বর, ইমেইল বা Facebook। যেকোনো একটি দিয়েই হবে। | Mobile number, email or Facebook. Any one is enough. |
| Sheet, the promise | আপনার নম্বর, ইমেইল বা Facebook কাউকে দেখানো হয় না। DeshMap এগুলো জমিয়েও রাখে না। রাখে শুধু একটি এলোমেলো করা ছাপ, যা দিয়ে আপনি আবার ঢুকতে পারেন। | Your number, email or Facebook is shown to nobody. DeshMap does not keep them either. It keeps only a scrambled mark that lets you sign in again. |
| Code sent | {where}-এ ৬ সংখ্যার কোড পাঠানো হয়েছে। ১০ মিনিটের মধ্যে লিখুন। | A 6-digit code was sent to {where}. Type it within 10 minutes. |
| Name, helper | আপনার পোস্টের পাশে এই নাম থাকবে। পরে বদলানো যায়। | This name will stand beside what you post. You can change it later. |
| Area, helper | DeshMap খুললে এই এলাকার মানচিত্র ও ফিড আগে আসবে। আপনার অবস্থান নেওয়া হয় না; এলাকা আপনি নিজে বেছে নেন। | DeshMap will open on this area's map and feed. Your position is not taken; you choose the area yourself. |
| Text message | (English only) | DeshMap code: 123456. Valid for 10 minutes. DeshMap never asks for this code by phone. |
| Way already used | এটি দিয়ে আগে থেকেই একটি অ্যাকাউন্ট আছে। সেটি দিয়ে ঢুকুন। | An account already uses this. Sign in with it instead. |
| Delete, what happens | অ্যাকাউন্ট, ঢোকার উপায়, অনুসরণ ও এলাকা এখনই মুছে যাবে। অপেক্ষায় থাকা জমা তুলে নেওয়া হবে। অনুমোদিত ছবি ও রিপোর্ট থাকবে, তবে আপনার সাথে কোনো যোগ থাকবে না। | The account, its ways to sign in, its follows and its area are deleted now. What is still waiting is withdrawn. Approved photos and reports stay, with no link to you. |

The line "Way already used" is shown only to a person who is signed in and has just proved, with a
code or on Facebook's screen, that the email, number or Facebook identity is theirs. It is never
an answer to typing somebody else's address (B10).

## 6. What is out of this step

| Out | Comes in |
|---|---|
| Posts, comments, reactions, the report flag; the public name shown to others | step 3 |
| Sign-up by a number outside Bangladesh | when the owner asks |
| Emails or texts from DeshMap other than the code (news, reminders) | not planned: DeshMap cannot, it keeps no address |
| Joining two accounts into one | not planned |
| A profile page, a profile picture, a list of followers | not planned in this step |
| A minimum age or an age question | the lawyer's review decides |

## 7. Rules

**One written rule changes, in the same pull request as the code:** `docs/SPEC.md` §8 "Sign-in:
passkey, display name only — no phone, no e-mail, no password" becomes: sign-in by a code sent to
an email address or a Bangladesh mobile number, or by Facebook, or by a passkey; any one is enough;
the email, number and Facebook identity are shown to nobody and are kept only as keyed marks.

Rules this step must keep:
- The display name is seen by its owner and moderators only (changes in step 3, not here).
- User-submitted content stays invisible until approved (changes in step 3, not here).
- A visitor's position stays on the device: the area is chosen by hand, never read from GPS.
- Contributing and following without an account stay possible, exactly as today.
- DeshMap gives no data away in bulk; the new addresses are not part of any public API.
- The repository is public: no key, no token, no real address or number in code, tests or docs.

## 8. What is needed from outside

The step is built and tested without any of these: a way lights up on the server when its settings
are given, and stays hidden until then (B1).

| Thing | For | From whom |
|---|---|---|
| A sending token of an email service, and a sender address on the DeshMap domain | the email way | owner (an account with such a service already exists for another DeshLoop product; the owner says whether DeshMap may have its own token there) |
| An account with a text-message provider that reaches all Bangladesh operators, with credit | the mobile way | owner signs up and pays; the plan names the provider the first adapter is built for |
| A Facebook developer app (app id and secret) | the Facebook way | owner makes it from their own Facebook account. While the app is in Facebook's development mode only the owner and the testers they name can sign in with it, which is enough for the private preview |
| The Facebook app set to live, with its access for the basic profile raised | the Facebook way, for the public | owner, in Facebook's dashboard, when DeshMap opens. Facebook asks for no review of an app that reads only the basic profile, but it does ask for a Privacy page and a Terms page that anyone can open, so those two pages must be outside the preview gate by then (the owner's word is needed for that) |
| The lawyer's review of the Privacy and Terms wording | opening to the public | owner |

## 9. Decided in this spec, not yet put to the owner

| # | Decision | Why | To change it |
|---|---|---|---|
| 1 | DeshMap keeps no email, number or Facebook identity, only a keyed mark and a masked form | the least that lets a person sign in again; a leak names nobody; it matches the owner's rule of 11 Dec 2026 for the warehouse (numbers only as fingerprints) | say so before opening. People who joined earlier would have to type their address again |
| 2 | Because of 1, DeshMap can never email or text its members | follows and alerts already reach people by web push | as 1 |
| 3 | Bangladesh mobile numbers only | texts abroad cost many times more and invite fraud by paid numbers | a setting and a card |
| 4 | Names are not unique; only names claiming to be DeshMap are refused | people share names; the owner ruled that nothing is blocked automatically in what people type | a list |
| 5 | Choosing an area follows it, and DeshMap opens on it for a signed-in person | the area is asked for a reason the person can see at once | B15, B16 |
| 6 | Deleting an account keeps approved photos and reports, unlinked | they are part of the public picture of a work and carry no name | B19 |
| 7 | A blocked person's marks stay refused after they delete the account | else a block is undone by deleting and joining again | B20 |
| 8 | Daily stops start at 200 texts and 2,000 emails | "a low stop the owner can raise" | a setting |
| 9 | The switch goes on in the private preview when the step has passed its walk, as in step 1; each way shows there once its settings exist | the owner's answer for step 1, read as standing | say so |
