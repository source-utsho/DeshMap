import { describe, expect, it, vi } from 'vitest';
import { Emitter } from './emitter';

describe('Emitter', () => {
  it('delivers payloads to every handler of the event only', () => {
    const e = new Emitter<{ a: number; b: string }>();
    const a1 = vi.fn();
    const a2 = vi.fn();
    const b = vi.fn();
    e.on('a', a1);
    e.on('a', a2);
    e.on('b', b);
    e.emit('a', 7);
    expect(a1).toHaveBeenCalledWith(7);
    expect(a2).toHaveBeenCalledWith(7);
    expect(b).not.toHaveBeenCalled();
  });
  it('stops delivering after the returned function is called', () => {
    const e = new Emitter<{ a: number }>();
    const handler = vi.fn();
    const off = e.on('a', handler);
    off();
    e.emit('a', 1);
    expect(handler).not.toHaveBeenCalled();
  });
  it('lets a handler remove itself while the event is delivered', () => {
    const e = new Emitter<{ a: number }>();
    const second = vi.fn();
    const off = e.on('a', () => off());
    e.on('a', second);
    e.emit('a', 1);
    e.emit('a', 2);
    expect(second).toHaveBeenCalledTimes(2);
  });
  it('forgets everything on clear', () => {
    const e = new Emitter<{ a: number }>();
    const handler = vi.fn();
    e.on('a', handler);
    e.clear();
    e.emit('a', 1);
    expect(handler).not.toHaveBeenCalled();
  });
});
