import { describe, expect, it } from 'vitest';
import { isKeyboardPan } from './keys';

const key = (init: Partial<KeyboardEvent> & { type?: string }) => ({ type: 'keydown', key: '', keyCode: 0, shiftKey: false, ...init }) as unknown as Event;

describe('isKeyboardPan', () => {
  it('an arrow key pans', () => {
    expect(isKeyboardPan(key({ key: 'ArrowLeft', keyCode: 37 }))).toBe(true);
    expect(isKeyboardPan(key({ key: 'ArrowDown' }))).toBe(true);
    expect(isKeyboardPan(key({ keyCode: 39 }))).toBe(true);
  });
  it('Shift with an arrow turns or tilts the map: not a pan', () => {
    expect(isKeyboardPan(key({ key: 'ArrowLeft', keyCode: 37, shiftKey: true }))).toBe(false);
  });
  it('+ and − zoom: not a pan', () => {
    expect(isKeyboardPan(key({ key: '+', keyCode: 187 }))).toBe(false);
    expect(isKeyboardPan(key({ key: '-', keyCode: 189 }))).toBe(false);
  });
  it('a mouse, touch or no event is not the keyboard', () => {
    expect(isKeyboardPan(undefined)).toBe(false);
    expect(isKeyboardPan({ type: 'mousedown' } as Event)).toBe(false);
    expect(isKeyboardPan({ type: 'keyup', key: 'ArrowLeft' } as unknown as Event)).toBe(false);
  });
});
