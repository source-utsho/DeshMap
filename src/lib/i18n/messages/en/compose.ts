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
  'sheet.another': 'Another member is signed in here now. Look at the name before you post.',
  // An answer was lost, and what was sent had been changed by the next try.
  'sheet.already': 'An earlier try had been posted after all, as it was then. What you have changed since is not in it. If you tap “Post” now, this becomes a second post.',
  'sheet.blocked': 'Posting from this phone or account is blocked.',
  'sheet.gone': 'This page is no longer in the record, so nothing can be posted on it.',
  'sheet.hour': 'You have reached the limit for one hour. You can post again from {time}.',
  'sheet.day': 'You have reached the limit for one day. You can post again from {time}.',
  'sheet.address': 'Too many tries from this internet connection. You can post again from {time}.',
  'sheet.tonight': '{time} tonight',

  // — card 8: photos on the server —

  // — card 9: the post camera and the member’s own blur —
  // Photos in the post sheet.
  'photo.add': 'Add a photo',
  'photo.title': 'Photos',
  'photo.nth': 'Photo {n}',
  'photo.when': 'When was photo {n} taken?',
  'photo.before': 'Before',
  'photo.during': 'During',
  'photo.after': 'After',
  'photo.blur': 'Blur',
  'photo.blur.nth': 'Blur part of photo {n}',
  'photo.remove': 'Remove',
  'photo.remove.nth': 'Remove photo {n}',
  'photo.sending': 'Sending photo {n} of {total}…',
  'photo.offline': 'No internet connection. Everything is still here. Try again when you are connected.',
  'photo.failed': 'Something did not work. Everything is still here. Try again.',
  'photo.gone.left': 'The photos did not stay when the page was left. Take them again if you like.',
  'photo.gone.another': 'The photos are gone: they were taken when another member was signed in.',
  'photo.stay': 'The photos stay only while this page is open. Signing in with Facebook leaves the page.',
  'photo.hour': 'You have reached the limit of photos for one hour. You can post photos again from {time}. Without the photos, words can be posted now.',
  'photo.unsent': 'Too many of your photos have reached DeshMap without being posted. They are deleted after a day, and then you can post photos again. Without the photos, words can be posted now.',
  // The server does not take one of them, and says why.
  'photo.refused.unusable': 'DeshMap cannot use photo {n}. Remove it, and take it again if you like.',
  'photo.refused.position': 'Photo {n} cannot be posted: its position cannot be read. Remove it and take it again.',
  'photo.refused.outside': 'Photo {n} cannot be posted: by the phone’s position it was taken outside Bangladesh. Remove it to post the rest.',
  'photo.refused.rough': 'Photo {n} cannot be posted: its position is too rough. Remove it and take it again in the open.',
  'photo.refused.stale': 'Photo {n} cannot be posted: its position was too old when it was taken. Remove it and take it again.',
  'photo.refused.clock': 'Photo {n} cannot be posted: by DeshMap’s clock its time is still to come. This phone says it is now {time}. If that is wrong, set the phone’s clock right, then remove the photo and take it again.',
  'photo.refused.old': 'Photo {n} cannot be posted: by DeshMap’s clock it was taken more than a day ago. This phone says it is now {time}. If that is wrong, set the phone’s clock right, then remove the photo and take it again.',
  // The camera, and the way to it. No line here may say that the position stays on the phone: it goes with the photo.
  'camera.rule': 'A photo needs the phone’s position. Without it you can post words only.', // SPEC §5
  'camera.sent': 'Your phone’s exact position goes to DeshMap with the photo. Everybody sees only the name of the union or upazila; only the moderator sees the exact spot.', // SPEC §5
  'camera.live': 'Live camera only. Old photos from the gallery are not taken.', // SPEC §5
  'camera.open': 'Open the camera',
  'camera.title': 'Camera',
  'camera.picture': 'What the camera sees now',
  'camera.shutter': 'Take a photo',
  'camera.done': 'Done',
  'camera.looking': 'Finding the phone’s position…',
  'camera.starting': 'Opening the camera…',
  'camera.ready': 'Tap the round button to take a photo. A post takes up to {n}.',
  'camera.taken': '{n} of {total} photos taken.',
  'camera.full': '{n} photos taken. A post takes no more.',
  'camera.wait.old': 'The phone’s last position is more than {n} seconds old. Waiting for a new one…',
  'camera.wait.rough': 'The phone’s position is still rough (± {distance}). A photo needs ± {limit} or better. Waiting…',
  'camera.wait.outside': 'The phone’s position is outside Bangladesh now, so no photo can be taken.',
  'camera.m': '{n} m',
  'camera.km': '{n} km',
  // Why there is no camera. That words can be posted is said by “camera.rule”, which stands above.
  'camera.no.refused': 'The phone’s position is not allowed, so no photo can be taken. To allow it, tap the sign beside the address in your browser, turn on “Location” and try again.',
  'camera.no.nowhere': 'The phone’s position was not found, so no photo can be taken. Try again in the open or by a window.',
  'camera.no.rough': 'The phone’s position is too rough (± {distance}), so no photo can be taken. It needs ± {limit} or better. Allow the phone’s exact location and try again in the open.',
  'camera.no.outside': 'The phone’s position is outside Bangladesh, so no photo can be taken.',
  'camera.no.cameraRefused': 'The camera is not allowed, so no photo can be taken. To allow it, tap the sign beside the address in your browser, turn on “Camera” and try again.',
  'camera.no.noCamera': 'No camera was found on this phone or computer, so no photo can be taken.',
  'camera.no.cameraBroken': 'The camera did not open, or it stopped. Close other apps that use it and try again.',
  'camera.no.otherBrowser': 'The camera cannot open here. To add photos, open DeshMap in your phone’s own browser, such as Chrome.',
  // The blur editor. What it says of the clear picture: “blur.forGood” of a photo in a post, “blur.onPhone” of one that was never sent, “blur.wasSent” of one that a first try had sent, “blur.unheard” when no answer to that came.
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
  'blur.wasSent': 'The clear picture went to DeshMap with your last try. It is destroyed there too, and cannot be brought back.',
  'blur.unheard': 'The clear picture may have reached DeshMap with your last try. It is in no post, nobody else sees it, and it is deleted after a day.',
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
  // The question (SPEC C15), and what is offered under it. “which.rough”: no list of works by a position that could mean another one.
  'which.title': 'Which work is this photo of?', // SPEC C15
  'which.photo': 'The photo taken just now',
  'which.looking': 'Looking for works near the photo…',
  'which.near': 'Near where the photo was taken',
  'which.distance.m': 'about {n} m away',
  'which.distance.near': 'very near',
  'which.more': 'Show {n} more',
  'which.nothing': 'No work whose exact site is known lies within 300 m of the photo. Search for the work below.',
  'which.rough': 'The phone’s position was rough when the photo was taken (± {distance}), so the works near it cannot be told. Search for the work below.',
  'which.failed': 'The works near the photo could not be loaded. Try again, or search for the work below.',
  'which.road': 'Works whose title names this road: {road}',
  'which.road.basis': 'The photo was taken on this road, by LGED’s road map. The exact site of these works is not known: choose one only if the photo is of it.',
  'which.road.all': '{n} in all: search for the others below.',
  'which.search': 'Search for a work',
  'which.search.or': 'Or search for a work',
  'which.notFound': 'No work was found for “{q}”. You can also type a part of its name, or of a road or an institution.',
  'which.none': 'None of these', // SPEC C15
  'which.none.note': 'The post then stands on the page of the union or upazila where the photo was taken.',
  // The page of such a post, in the place of its name: only the server knows which it is.
  'here.name': 'the photo’s union or upazila',
  'here.needsPhoto': 'Without a photo the place is not known. Take a photo again, or choose another page.',
  // The work's site.
  'pin.label': 'Pin it here', // SPEC C16
  'pin.then': 'If a moderator approves, the map will show the work at this spot.', // SPEC §5
  // “.nth”: with several photos.
  'pin.spot': 'The spot: where the phone was when the photo was taken, accurate to about {m} m.',
  'pin.spot.nth': 'The spot: where the phone was when photo {n} was taken, accurate to about {m} m.',
  'pin.rough': 'The phone’s position was rough when the photo was taken (± {m} m): not exact enough for a pin. Take another photo in the open.',
  'pin.rough.nth': 'The phone’s position was rough when photo {n} was taken (± {m} m): not exact enough for a pin. Take another photo in the open.',
  'site.question': 'Is this the site?', // contrib “confirm.question”
  'site.yes': 'Yes, this is it',
  'site.no': 'No',
  'site.not_sure': 'Not sure',
  'site.note': 'Your answer goes right after the post. It counts only once a moderator has looked at it.',
  // Under “Posted”.
  'sent.pin.waits': 'Your pin waits for a moderator to check it.',
  'sent.pin.notTaken': 'The pin was not taken. The post stands without it.',
  'sent.site.going': 'Sending your answer about the site…',
  'sent.site.waits': 'Your answer about the site waits for a moderator to check it.',
  'sent.site.already': 'You had answered about this site before, so the new answer was not taken.',
  'sent.site.failed': 'Your answer about the site could not be sent. The post stands.',
  'sent.site.unheard': 'The connection broke, so it is not known whether your answer about the site arrived. The post stands.',
  // At the camera view's shutter and on /capture.
  'shot.joined': 'You are signed in. You can take the photo now.',
  'shot.finish': 'Finish your post',

  // — card 11: the old forms close —
  // At an address of the old photo or report form.
  'closed.form': 'Photos and words about a work are posts now. As soon as you post, everybody sees it, under the name you choose.',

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
  'comment.another': 'Another member is signed in here now. Look at the name before you send it.',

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
