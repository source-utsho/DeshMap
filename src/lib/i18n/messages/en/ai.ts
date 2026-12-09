import type { Translation } from '../../core';
import type { ai as source } from '../bn/ai';

export const ai: Translation<typeof source> = {
  'heading': 'What this means',
  'label': 'Machine-written explanation',
  'chip': 'Machine-written',
  'line.what': 'What and where',
  'line.pay': 'Who pays, how much',
  'line.when': 'Who does it, by when',
  'original.heading': 'As published on the official page',
  'original.inEnglish': 'in English',
  'original.inBangla': 'in Bangla',
  'how.summary': 'How this was written',
  'how.body':
    'An AI model wrote this in plain words from the facts published on the official pages. Every number, date and name in it was checked against those facts, but it can still be wrong. To be sure, read the official records.',
  'how.records': 'See the official records',
  'how.written': 'Written on {date}',
  'how.model': 'model',
};
