// Sentences with a link inside ("In 2019-20 <office> held 67% …"): the translator fills
// placeholders with text, so a placeholder that must become an element is filled with a marked
// slot name, and the finished sentence is split at the marks. Pure; tested in slots.test.ts.

const MARK = '\u0001';

/** The value to give a placeholder that will be replaced by an element. */
export function slot(name: string): string {
  return `${MARK}${name}${MARK}`;
}

export type SlotPart = { text: string } | { slot: string };

/** A filled sentence cut into text and slots, in order. */
export function splitSlots(text: string): SlotPart[] {
  return text
    .split(MARK)
    .map((piece, i): SlotPart => (i % 2 === 1 ? { slot: piece } : { text: piece }))
    .filter((p) => !('text' in p) || p.text !== '');
}
