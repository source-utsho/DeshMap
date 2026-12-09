import type { Translation } from '../../core';
import type { share as source } from '../bn/share';

export const share: Translation<typeof source> = {
  'button': 'Share',
  'copied': 'Link copied.',
  'failed': 'The link could not be copied.',
};
