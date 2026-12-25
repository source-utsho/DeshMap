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

  // — card 10: the camera-first flow —

  // — card 11: the old forms close —

  // — card 12: posts in the feed, the server —

  // — card 13: posts in the feed, the screen —
  // "Post" where it stands on no page, as in the feed: which page is the post for (SPEC C2)?
  'choose.title': 'Which page is this post for?',
  'choose.near': '{kind} · on your map now',
  'choose.search': 'Search for a work, place, office or firm',
  'choose.search.or': 'Or search for a work, place, office or firm',
  'choose.none': 'Nothing was found for “{q}”. You can also type a part of the name of an office or a firm.',
  'choose.another': 'Another page',

  // — card 14: comments and likes —
  'comment.words': 'Your comment',
  'comment.over': { one: '{n} letter too many', other: '{n} letters too many' },
  'comment.heavy': 'One comment cannot hold so many signs. Make it a little shorter.',
  'comment.everybody': 'As soon as you send it, everybody sees it, under the name “{name}”.',
  'comment.everybody.nameless': 'As soon as you send it, everybody sees it, under the name you chose.',
  'comment.send': 'Send',
  'comment.sending': 'Sending…',
  'comment.signedOut': 'You are signed out. Sign in again to comment.',
  'comment.signIn': 'Sign in',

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
