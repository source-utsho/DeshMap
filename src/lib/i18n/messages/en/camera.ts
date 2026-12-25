import type { Translation } from '../../core';
import type { camera as source } from '../bn/camera';

export const camera: Translation<typeof source> = {
  'title': 'Camera view',

  'start.title': 'Point the camera to see government works near you',
  'start.body': 'Wherever you point the back camera, works within a kilometre whose exact site is known float on the screen.',
  'start.private': 'The camera’s picture never leaves this phone, and nothing is taken until you press the shutter. A photo you take is sent only when you press “Send”. Your position stays on this phone.',
  // In its place while people's posts are on: SPEC §5 of network step 3, as in compose “camera.rule”, “camera.sent”, “camera.live”.
  'start.rule': 'A photo needs the phone’s position. Without it you can post words only.',
  'start.sent': 'Your phone’s exact position goes to DeshMap with the photo. Everybody sees only the name of the union or upazila; only the moderator sees the exact spot.',
  'start.live': 'Live camera only. Old photos from the gallery are not taken.',
  'start.button': 'Turn on the camera',
  'start.list': 'See today’s list',
  'start.starting': 'Starting…',

  'refused.title': 'The camera could not be turned on',
  'refused.body': 'To allow it, tap the sign beside the address in your browser and turn on “Camera”. Meanwhile, see the works near you as a list.',
  'refused.otherApp': 'The camera cannot open here. To add photos, open DeshMap in your phone’s own browser, such as Chrome.', // compose “camera.no.otherBrowser”
  'nocamera.title': 'No camera was found on this device',
  'nocamera.body': 'See the works near you as a list.',

  'reason.compass': 'This phone gives no compass — showing a list',
  'reason.poorCompass': 'The compass is not reliable — showing a list',
  'reason.gps': 'Your position is rough (± {distance}) — showing a list',
  'compass.ask': 'Turn on the compass',

  'locating': 'Finding your position…',
  'position.denied': 'No position, so works near you cannot be found. To allow it later, tap the sign beside the address in your browser and turn on “Location”.',
  'position.unavailable': 'No position was found. Try again in the open or by a window.',
  'loadFailed': 'The works near you could not be fetched. Check the connection and try again.',

  'card.thisRoad': 'This road',
  'distance.about': 'about {distance}',
  'distance.m': '{n} m',
  'distance.km': '{n} km',
  'distance.near': 'very near',
  'card.open': '{headline}, {distance} — see the work',
  'edge.left': '← {n}',
  'edge.right': '{n} →',
  'edge.leftLabel': { one: '{n} more work to the left', other: '{n} more works to the left' },
  'edge.rightLabel': { one: '{n} more work to the right', other: '{n} more works to the right' },
  'edge.here': '{n} more here',
  'edge.hereLabel': { one: '{n} more work this way has no room for a card — see the list', other: '{n} more works this way have no room for a card — see the list' },
  'none': 'No work with a known exact site within a kilometre.',

  'tray': { one: 'Around you in {place}: {n} work, exact site not published', other: 'Around you in {place}: {n} works, exact sites not published' },
  'tray.none': 'Around you in {place}: no works without a known site',
  'tray.list': 'List',

  'list.title': 'Works near you, nearest first',

  'control.map': 'Back to the map',
  'control.list': 'Show as a list',
  'control.cards': 'Show on the camera',
  'shutter': 'Add a photo of {headline}',
  'shutter.take': 'Take a photo',
  'capture.title': 'Send a photo',
  'shutter.none': 'No work with a known exact site within 300 m: after the photo, find the work and choose it',
  'shutter.rough': 'Your position is rough, so which work this is cannot be told: after the photo, find the work and choose it',

  'help.button': 'Why “about”?',
  'help.title': 'Why direction and distance are “about”',
  'help.gps': 'A phone’s GPS is usually off by 5-15 m and its compass by 5-15°. So a card shows the direction of a work and roughly how far it is, not which building.',
  'help.shown': 'Cards float only for works whose exact site (a pin) or road line is published. The others are known only to their union or upazila: they are counted in the tray at the bottom and never shown in any direction.',
  'help.private': 'The camera’s picture never leaves this phone; a photo from the shutter is sent only when you press “Send”. Nor does your position leave it: works are fetched for the square of about 10 km you are in and the squares around it, the same request wherever in that square you stand.',
  // In its place while people's posts are on.
  'help.posts': 'What the camera sees is not sent anywhere. A photo you take is sent only when you post it, and with it goes the phone’s exact position when it was taken. The works near you are fetched for the square of about 10 km you are in and the squares around it, the same request wherever in that square you stand.',
  'help.close': 'Got it',

  'calibrate.title': 'The compass is unsure of north',
  'calibrate.body': 'Move the phone in a figure of eight',
  'calibrate.close': 'Got it',
};
