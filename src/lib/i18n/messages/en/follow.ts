import type { Translation } from '../../core';
import type { follow as source } from '../bn/follow';

export const follow: Translation<typeof source> = {
  'button.follow': 'Follow',
  'button.following': 'Following',
  'soon': 'Following is coming soon.',
  'page.title': 'Following',
  'page.empty': 'You are not following anything yet. Tap “Follow” on the page of a place, a work or a firm.',
};
