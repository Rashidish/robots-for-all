import { describe, expect, it, vi } from 'vitest';
import { keepAwake, wantsProjector, withProjector } from './projector';

describe('projector mode (EV-51)', () => {
  it('opens straight into projector mode with ?full=1, and keeps the other options', () => {
    expect(wantsProjector('?c=abc&full=1')).toBe(true);
    expect(wantsProjector('?c=abc')).toBe(false);
    expect(wantsProjector('?full=0')).toBe(false);
    expect(withProjector('?c=abc', true)).toBe('?c=abc&full=1');
    expect(withProjector('?c=abc&full=1', false)).toBe('?c=abc');
    expect(withProjector('?full=1', false)).toBe('');
  });

  it('keeps the screen awake, asks again when the page comes back, and lets go when stopped', async () => {
    const release = vi.fn(() => Promise.resolve());
    const request = vi.fn(() => Promise.resolve({ release }));
    const listeners: (() => void)[] = [];
    const doc = {
      visibilityState: 'visible',
      addEventListener: (_: string, fn: () => void) => void listeners.push(fn),
      removeEventListener: vi.fn()
    };
    const stop = keepAwake({ wakeLock: { request } }, doc);
    expect(request).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'hidden';
    listeners.forEach((f) => f());
    expect(request).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'visible';
    listeners.forEach((f) => f());
    expect(request).toHaveBeenCalledTimes(2);
    await Promise.resolve();
    stop();
    expect(release).toHaveBeenCalled();
    expect(doc.removeEventListener).toHaveBeenCalled();
  });

  it('does nothing where the browser has no wake lock', () => {
    const doc = {
      visibilityState: 'visible',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    };
    keepAwake({}, doc)();
    expect(doc.addEventListener).not.toHaveBeenCalled();
  });
});
