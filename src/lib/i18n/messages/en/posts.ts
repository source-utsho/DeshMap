import type { Translation } from '../../core';
import type { posts as source } from '../bn/posts';

export const posts: Translation<typeof source> = {
  // — card 2: posting: words, delete, limits —

  // — card 3: the strip and the page facts —
  'strip.record': 'In the record:',
  'strip.thatDay': 'that day: {stage}',

  // — card 4: reading posts —

  // — card 5: the post card and the pages —
  'title': 'Posts',
  'nav': 'Posts ({n})',
  'intro': 'Posts are people’s own words, under names they chose. DeshMap does not check them first.',
  'none': 'No posts on this page yet.',
  'header.office': 'This page is made from the public record and people’s posts. This office does not run it.',
  'header.firm': 'This page is made from the public record and people’s posts. This firm does not run it.',
  'older': 'Older',
  'older.loading': 'Older posts are coming…',
  'older.offline': 'No connection, so the older posts could not be loaded.',
  'older.failed': 'The older posts could not be loaded just now. Try again in a little while.',
  'ended': 'These are the newest {n} posts. The list ends here.',
  'by': 'Post by {name}',
  'nobody': 'A citizen',
  'about': 'Posted on the page:',
  'gone': 'This page is no longer in the record.',
  'photo.place': 'Taken in {place}, by the phone’s position',
  'photo.site': 'Taken at the work’s site, by the phone’s position',
  'photo.alt': 'Photo by {name}',
  'photo.alt.of': 'Photo {n}/{total} by {name}',
  'photo.before': 'Before the work',
  'photo.during': 'During the work',
  'photo.after': 'After the work',
  'likes': { one: '{n} like', other: '{n} likes' },
  'comments': { one: '{n} comment', other: '{n} comments' },
  'comments.none': 'No comments yet',
  'comments.open': 'Comments',
  'menu': 'Menu of this post',
  'delete': 'Delete',
  'delete.title': 'Delete this post?',
  'delete.what': 'The post, its photos, comments and likes are deleted for everybody, for good. This cannot be undone.',
  'delete.keep': 'Keep it',
  'delete.yes': 'Yes, delete it',
  'delete.done': 'Your post has been deleted.',
  'delete.gone': 'The post is no longer there.',
  'delete.signedOut': 'You are signed out. Sign in again, then delete it.',
  'delete.signIn': 'Sign in',
  'delete.notYours': 'The post was not deleted: another member is signed in here now, and it is not theirs.',
  'delete.limit': 'Too many tries. Try again in {time}.',
  'delete.offline': 'No internet connection. Try again when you are connected.',
  'delete.network': 'The connection broke before an answer came. Try again.',
  'delete.failed': 'Something did not work. Try again.',
  'strip.says': 'This is what the record says. The record does not say why it is late or who is at fault.',
  'hidden': 'This post is hidden until a moderator looks.',
  'removed': 'A moderator has removed this post.',
  'waiting': 'This post is waiting for a moderator to look.',
  'onlyYou': 'Only you and the moderator can see it now.',
  'address.title': 'Post: {page}',
  'address.closed': 'Post',
  'address.toPage': 'Go to the page it was on',

  // — card 6: join before acting —

  // — card 7: the post sheet —

  // — card 8: photos on the server —

  // — card 9: the post camera and the member’s own blur —
  'blur': 'Blur part of a photo',
  'blur.which': 'Which photo?',
  'blur.photo': 'Photo {n}/{total}',

  // — card 10: the camera-first flow —

  // — card 11: the old forms close —

  // — card 12: posts in the feed, the server —

  // — card 13: posts in the feed, the screen —

  // — card 14: comments and likes —
  'like': 'Like',
  'like.do': 'Like this post',
  'like.lead': 'Join DeshMap to like a post. Who liked it is shown to nobody.',
  'comment.lead': 'Join DeshMap to comment. The name you choose will stand beside your comment.',
  'comment.button': 'Write a comment',
  'comment.sent': 'Your comment is live for everyone now.',
  'comments.more': 'More comments',
  'comments.loading': 'More comments are coming…',
  'comments.ended': 'These are the first {n} comments. The list ends here.',
  'comment.delete.title': 'Delete this comment?',
  'comment.delete.what': 'The comment is deleted for everybody, for good. This cannot be undone.',
  'comment.delete.done': 'Your comment has been deleted.',
  'comment.delete.gone': 'The comment is no longer there.',
  'comment.delete.notYours': 'The comment was not deleted: another member is signed in here now, and it is not theirs.',
  'act.signedOut': 'You are signed out. Sign in again first.',
  'act.blocked': 'Likes and comments from this phone or account are blocked.',
  'act.gone': 'This post is no longer open to everybody.',
  'act.day': 'You have reached the limit of comments for one day. You can comment again in {time}.',

  // — card 15: My page and the way to it —

  // — card 16: latest posts on the map’s sheets —
  'sheet.title': 'Latest posts from people',
  'sheet.all': 'All posts on this page',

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
