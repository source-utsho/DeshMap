import type { Translation } from '../../core';
import type { compose as source } from '../bn/compose';

export const compose: Translation<typeof source> = {
  // — card 2: posting: words, delete, limits —

  // — card 3: the strip and the page facts —

  // — card 4: reading posts —

  // — card 5: the post card and the pages —

  // — card 6: join before acting —
  'post.button': 'Post', // SPEC C2
  'lead.post': 'Join DeshMap to post. The name you choose will stand beside your post.', // SPEC §5
  // SPEC §5, on a work's page, under "Have you seen this work yourself?" (contrib entry.heading).
  'entry.note': 'Write what you saw. Your post stands on this page, under the name you choose.',
  'entry.map': 'Or help the map. Others see what you add only after a moderator has approved it.',

  // — card 7: the post sheet —
  'sheet.page': 'For the page:',
  'sheet.words': 'Write what you saw or know',
  'sheet.over': { one: '{n} letter too many', other: '{n} letters too many' },
  'sheet.heavy': 'One post cannot hold so many signs. Make it a little shorter.',
  'sheet.everybody': 'As soon as you post, everybody sees it, under the name “{name}”.', // SPEC §5
  'sheet.everybody.nameless': 'As soon as you post, everybody sees it, under the name you chose.',
  'sheet.private': 'Do not write a private person’s phone number, ID number or home address.', // SPEC §5
  'sheet.rules': 'Rules for posts', // SPEC C52
  'sheet.sending': 'Posting…',
  'sheet.sent': 'Posted. It is live for everyone now.', // SPEC §5, "After posting"
  'sheet.sent.notShown': 'DeshMap has your post. Not everybody can see it now.',
  'sheet.see': 'See your post',
  // What can go wrong. No line says that nothing was posted when no answer came: nobody knows.
  'sheet.offline': 'No internet connection. Your words are still here. Try again when you are connected.',
  'sheet.network': 'The connection broke before an answer came. Try again: it is posted only once.',
  'sheet.failed': 'Something did not work. Your words are still here. Try again.',
  'sheet.later': 'Your post may not have gone through. Tap “Post” on the same page again: your words are kept.',
  'sheet.nameless': 'Your name could not be loaded. Check the internet connection and try again.',
  'sheet.signedOut': 'You are signed out. Sign in again to post.',
  'sheet.wordsStay': 'Your words will not be lost.',
  'sheet.signIn': 'Sign in',
  'sheet.blocked': 'Posting from this phone or account is blocked.',
  'sheet.gone': 'This page is no longer in the record, so nothing can be posted on it.',
  'sheet.hour': 'You have reached the limit for one hour. You can post again from {time}.',
  'sheet.day': 'You have reached the limit for one day. You can post again from {time}.',
  'sheet.address': 'Too many tries from this internet connection. You can post again from {time}.',
  'sheet.tonight': '{time} tonight',

  // — card 8: photos on the server —

  // — card 9: the post camera and the member’s own blur —
  // The blur editor. “blur.forGood” stands there before a photo of a post is blurred, “blur.onPhone” before one is sent.
  'blur.photo': 'The photo, to mark parts on',
  'blur.hint': 'Draw a finger over the part to blur. Tap a mark to take it away.',
  'blur.keys': 'The arrow keys move the mark, + and - make it larger or smaller.',
  'blur.mark': 'Blurred part {n}, remove',
  'blur.undo': 'Undo',
  'blur.add': 'Add a mark',
  'blur.count': { one: '{n} part will be blurred.', other: '{n} parts will be blurred.' },
  'blur.full': 'That is the most at one time. You can blur more afterwards.',
  'blur.forGood': 'The clear picture is then destroyed. It cannot be brought back.',
  'blur.onPhone': 'The clear picture does not leave your phone.',
  'blur.yes': 'Blur these parts',
  'blur.use': 'Done',
  'blur.busy': 'Blurring…',
  'blur.done': 'Blurred. The clear picture is gone.',
  // Said on the page when the sheet was closed before the answer came.
  'blur.late': 'The photo may not have been blurred. Try again from the post’s menu.',
  'blur.missing': 'The photo could not be loaded. Check the internet connection and try again.',
  // What can go wrong. No line says that nothing was blurred when no answer came: nobody knows.
  'blur.signedOut': 'You are signed out. Sign in again and come back here: your marks stay.',
  'blur.signIn': 'Sign in',
  'blur.blocked': 'Changing photos from this phone or account is blocked. You can still delete the post.',
  'blur.gone': 'The photo is no longer there, or another member is signed in here now.',
  'blur.offline': 'No internet connection. Your marks are still here. Try again when you are connected.',
  'blur.network': 'The connection broke before an answer came. Your marks are still here. Try again.',
  'blur.failed': 'Something did not work. Your marks are still here. Try again.',
  'blur.limit': 'Too many tries. Try again in {time}.',

  // — card 10: the camera-first flow —

  // — card 11: the old forms close —

  // — card 12: posts in the feed, the server —

  // — card 13: posts in the feed, the screen —

  // — card 14: comments and likes —

  // — card 15: My page and the way to it —

  // — card 16: latest posts on the map’s sheets —

  // — card 17: part 2 data, reports —

  // — card 18: reporting on screen, hidden lines —

  // — card 19: removal requests on the server —

  // — card 20: the removal form and the private link —

  // — card 21: blur requests —

  // — card 22: each moderator signs in as themselves —

  // — card 23: one queue on a phone —

  // — card 24: the item and the spot —

  // — card 25: the moderator’s acts on the server —

  // — card 26: the acts on screen —

  // — card 27: told and heard once —

  // — card 28: alerts at once —

  // — card 29: the hold —

  // — card 30: the rules for posts —

  // — card 31: Terms and Privacy —

  // — card 32: leaving, the member’s choice —

  // — card 33: docs —
};
