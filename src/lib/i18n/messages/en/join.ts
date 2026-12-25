import type { Translation } from '../../core';
import type { join as source } from '../bn/join';

export const join: Translation<typeof source> = {
  'entry.button': 'Join',
  'entry.lead': 'Join, and your area and what you follow go with you to any phone. No password needed.',
  'entry.following': 'Join, and you will have what you follow on any phone.', // true with nothing followed yet too (C18 N11)

  title: 'Join DeshMap',
  under: 'Mobile number, email or Facebook. Any one is enough.',
  promise:
    'Your number, email or Facebook is shown to nobody. DeshMap keeps them locked, only to let you sign in again.',
  // The same without Facebook, when no Facebook app is set up (card C10b).
  'under.no.facebook': 'Mobile number or email. Either one is enough.',
  'promise.no.facebook':
    'Your number or email is shown to nobody. DeshMap keeps them locked, only to let you sign in again.',
  // The same for every other set of ways a server may have set up (card C15 item 14).
  'under.mobile.facebook': 'Mobile number or Facebook. Either one is enough.',
  'under.email.facebook': 'Email or Facebook. Either one is enough.',
  'under.mobile': 'Your mobile number is enough.',
  'under.email': 'Your email is enough.',
  'under.facebook': 'Your Facebook is enough.',
  'promise.mobile.facebook':
    'Your number or Facebook is shown to nobody. DeshMap keeps them locked, only to let you sign in again.',
  'promise.email.facebook':
    'Your email or Facebook is shown to nobody. DeshMap keeps them locked, only to let you sign in again.',
  'promise.mobile': 'Your number is shown to nobody. DeshMap keeps it locked, only to let you sign in again.',
  'promise.email': 'Your email is shown to nobody. DeshMap keeps it locked, only to let you sign in again.',
  'promise.facebook': 'Your Facebook is shown to nobody. DeshMap keeps it locked, only to let you sign in again.',
  returning: 'Joined before? Use the same number, email or Facebook to sign in.',
  'returning.no.facebook': 'Joined before? Use the same number or email to sign in.',
  'returning.mobile.facebook': 'Joined before? Use the same number or Facebook to sign in.',
  'returning.email.facebook': 'Joined before? Use the same email or Facebook to sign in.',
  'returning.mobile': 'Joined before? Use the same number to sign in.',
  'returning.email': 'Joined before? Use the same email to sign in.',
  'returning.facebook': 'Joined before? Use the same Facebook to sign in.',
  close: 'Close',
  back: 'Back',
  loading: 'Opening…',

  'way.mobile': 'With a mobile number',
  'way.email': 'With email',
  'way.stopped': 'Closed today',
  'way.stopped.line': '{way} is closed for today. Try another way.',
  'way.stopped.all': 'No codes can be sent today. Please try again tomorrow.',
  'way.name.mobile': 'Mobile number',
  'way.name.email': 'Email',
  'way.none': 'Joining with a code is not open right now. If you have a passkey, sign in with it.',
  'way.facebook': 'Continue with Facebook',
  'facebook.no': 'You did not say yes on Facebook, so you are not signed in. Try again, or use another way.',
  'facebook.retry': 'Signing in with Facebook did not work. Try again.',
  'facebook.refused': 'This Facebook account cannot be used on DeshMap.',
  'facebook.taken': 'This Facebook is already used by another account. Sign in to that one.', // C15 item 25
  'facebook.too.many': 'No more ways to sign in can be added to this account. Remove one first.', // C15 item 25
  'facebook.limited': 'Too many tries from here. Wait a while and try again.',
  'facebook.off': 'Signing in with Facebook is not open right now. Use another way.',
  or: 'or',
  passkey: 'Sign in with a passkey',
  'passkey.hint': 'If you made a passkey before',
  'passkey.unknown': 'DeshMap does not know this passkey. Sign in with your number or email.',
  'passkey.not.finished': 'Passkey sign-in did not finish. You can also use your mobile number or email.', // C15 item 43
  'passkey.not.finished.mobile': 'Passkey sign-in did not finish. You can also use your mobile number.',
  'passkey.not.finished.email': 'Passkey sign-in did not finish. You can also use your email.',
  'passkey.not.finished.none': 'Passkey sign-in did not finish.',

  'mobile.title': 'Your mobile number',
  'mobile.label': 'Mobile number',
  'mobile.hint': 'Starts with 01, 11 digits',
  'mobile.invalid': 'This does not look like a Bangladesh mobile number. Type 11 digits starting with 01.',
  'email.title': 'Your email',
  'email.label': 'Email address',
  'email.hint': 'Like name@example.com',
  'email.invalid': 'This email address does not look right. Check it and type it again.',
  'send.button': 'Send code',
  'send.limited': 'Too many codes were sent to this address. Try again in {time}.',
  'send.failed': 'The code could not be sent. Try again, or use another way.',
  'send.stopped': '{way} is closed for today.',
  'send.try.other': 'Try with {way}',

  'code.title': 'Type the code',
  'code.sent': 'A 6-digit code was sent to {where}. Type it within 10 minutes.',
  'code.label': '6-digit code',
  'code.button': 'Confirm',
  'code.preview': 'Preview: no message was sent. Your code is {code}',
  'code.resend': 'Send a new code',
  'code.resend.wait': { one: 'You can ask for a new code in {n} second', other: 'You can ask for a new code in {n} seconds' },
  'code.resent': 'A new code was sent.',
  'code.change.mobile': 'Change number',
  'code.change.email': 'Change email',
  'code.spam': 'If the email does not come, look in the spam folder too.',
  'code.wrong': { one: 'That code is not right. You can try {n} more time.', other: 'That code is not right. You can try {n} more times.' },
  'code.wrong.last': 'That code is not right, and it cannot be tried again. Ask for a new code.',
  'code.gone': 'This code has run out. Ask for a new code.',
  'code.wait': { one: 'You can ask for a new code in {n} second.', other: 'You can ask for a new code in {n} seconds.' },
  'code.invalid': 'Type the 6-digit code.',

  'name.title': 'Your name',
  'name.label': 'The name people will see',
  'name.helper': 'This name will stand beside what you post. You can change it later.',
  'name.button': 'Continue',
  'name.empty': 'Type a name.',
  'name.short': 'Type at least 2 letters.',
  'name.long': 'Keep the name within 40 letters.',
  'name.reserved': 'DeshMap keeps this name for itself. Type another name.',
  'name.no.proof': 'This took too long. Please start again.',

  // The area step (B6, B15; card C7): after the name, skippable.
  'area.title': 'Your area',
  'area.helper': 'DeshMap will open on this area’s map and feed.', // SPEC §5
  'area.follows': 'Choosing it also adds it to what you follow.', // C11c
  'area.offered': 'The place you were looking at on the map',
  'area.offered.choose': 'Choose {place}', // the offered place as a button with a verb (C18 item 3)
  'area.search.label': 'Or search for another place',
  'area.search.first': 'Search for your area',
  'area.search.hint': 'Type the name of a district, upazila, union, city or pourashava',
  'area.results': 'Places that match',
  'area.searching': 'Searching…',
  'area.none': 'No district, upazila, union, city or pourashava has that name. Check the spelling.',
  'area.search.failed': 'The search did not work.',
  'area.search.again': 'Search again',
  'area.skip': 'Not now',
  'area.continue': 'Continue', // "Keep my area where I am" on, the place known (C18 item 2)
  'area.later': 'You can choose one later on “My page” too.',
  'area.not.place': 'This place cannot be an area. Choose a district, upazila or union.',
  'area.blocked': 'An area cannot be chosen on this account now.',
  'area.signed.out': 'You are signed out. Sign in again to choose an area.', // C15 item 19

  // The passkey offer (B8; card C7): once, after a new account is made.
  'offer.title': 'Add a passkey?',
  'offer.lead': 'The fastest way back in next time: your phone’s fingerprint, face or screen lock. No code needed.',
  'offer.add': 'Add a passkey',
  'offer.skip': 'Not now',
  'offer.later': 'You can add one later on “My page” too.',
  'offer.cancelled': 'No passkey was added. Try again, or choose “Not now”.',
  'offer.area': 'Your area is {place}. You now follow it: it is on your Following page.',
  'offer.area.full': 'Your area is {place}. Your list of follows is full, so it was not followed.',
  // Where the member is now ("Keep my area where I am"), in the switch's own words (contrib position.here.*): the area step's card and the passkey offer; not a chosen area (C18 item 2).
  'here.place': 'Here now: {place}. You follow it while you are there.',
  'here.place.full': 'Here now: {place}. Your list of follows is full, so it is not followed.',
  'here.now': 'Here now: {place}.',

  'done.joined': 'Welcome to DeshMap, {name}.',
  'done.signed.in': 'You are signed in.',

  // Deleting the account on /me (B19, B20; card C12 part b).
  'delete.heading': 'Deleting the account',
  'delete.lead': 'You can delete your account at any time. You will see first what is deleted and what stays.',
  'delete.button': 'Delete account',
  'delete.title': 'Delete this account?',
  'delete.what':
    'The account, its ways to sign in (with the stored number, email and Facebook), its follows and its areas are deleted now. What is still waiting is withdrawn. Approved photos and reports stay, with no link to you.',
  'delete.also': 'The stored position and the passkeys go too, you are signed out on every phone and computer, and the follow list on this device is cleared.',
  'delete.final': 'This cannot be undone. Joining again later makes a new account.',
  'delete.final.blocked': 'This cannot be undone, and the same number, email or Facebook cannot be used to join again.',
  'delete.confirm': 'Yes, delete it now',
  'delete.keep': 'Keep my account',
  'delete.done': 'Your account was deleted. You are signed out on every phone and computer.',
  'delete.done.maybe': 'If you had an account here, it has been deleted.',
  'delete.error.signed_out': 'You are signed out, so nothing was deleted. Sign in again and try once more.',
  'delete.error.signed_out.after': 'You are signed out now: the account was most probably deleted by the earlier try that got no clear answer.',
  'delete.error.forbidden': 'This page could not delete the account, and nothing was deleted. Open the page again and try once more.',
  'delete.error.rate_limited': 'Too many tries, and nothing was deleted. Try again in a few minutes.',
  'delete.error.offline': 'No internet connection, and nothing was deleted. Try again when you are connected.',
  'delete.error.network': 'The connection broke before an answer came, so it is not known whether the account was deleted. Try again.',
  'delete.error.generic': 'Something did not work. Try again.',
  'delete.error.unknown': 'It is not known whether the account was deleted: an earlier try got no clear answer. When you are connected, reload the page to see: if you are still signed in, it was not deleted.',

  refused: 'This number or email cannot be used on DeshMap.',
  'rate.limited': 'Too many tries. Try again in {time}.',
  offline: 'No internet connection. Try again when you are connected.',
  network: 'The connection had a problem. Try again.',
  'try.again': 'Something did not work. Try again.',
  'start.again': 'Start again',
};
