// What a member may write (docs/specs/network-3-posts, C3, C31, C39): how long a post, a comment and
// a request for removal may be, counted as people count letters. Nothing typed is judged, blocked or
// changed (ruling 11): cleanText takes out what cannot be seen and can deceive, and that is all.
// Pure, with no server import: the post sheet counts with the same functions.

import { cleanText, letterCount, type TextCheck } from '../contrib/rules';

export const MAX_POST_LETTERS = 500;
export const MAX_COMMENT_LETTERS = 300;
export const MAX_ASK_LETTERS = 1_000;

/** Where the tables stop words (2,000 code points for a post, 1,200 for a comment): Bangla text has about two for a letter. */
const CODE_POINTS_A_LETTER = 4;

/** Spaces, the braille cell without a dot, and characters that only steer others: a joiner that joins nothing shows an empty post. */
const NOTHING_TO_SEE = /^[\s\u2800\p{Default_Ignorable_Code_Point}]*$/u;

function check(input: string, letters: number): TextCheck {
  const text = cleanText(input);
  if (NOTHING_TO_SEE.test(text)) return { ok: false, reason: 'empty' };
  if (letterCount(text) > letters || [...text].length > letters * CODE_POINTS_A_LETTER) return { ok: false, reason: 'too_long' };
  return { ok: true, text };
}

/** The words of a post, after cleaning. `empty` is the caller's to allow: a post may be photos alone (C3). */
export const checkPostText = (input: string): TextCheck => check(input, MAX_POST_LETTERS);
export const checkCommentText = (input: string): TextCheck => check(input, MAX_COMMENT_LETTERS);
/** The words of a request for removal or a blur: its table must take 4,000 code points. */
export const checkAskText = (input: string): TextCheck => check(input, MAX_ASK_LETTERS);
