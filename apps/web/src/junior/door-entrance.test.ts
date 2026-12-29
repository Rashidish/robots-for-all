import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  doorEntrance,
  IN_VIEW,
  markSeen,
  PLAY_MS,
  SEEN_KEY,
  seenThisSession
} from './door-entrance';

// JR-ART: the Junior door's entrance plays once per session, only when 40% in view.
function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v)
  };
}

function fakeDoor() {
  const classes = new Set(['junior-door', 'seen']);
  const classList = {
    add: (c: string) => void classes.add(c),
    remove: (c: string) => void classes.delete(c),
    contains: (c: string) => classes.has(c)
  };
  return { classes, door: { classList } as unknown as HTMLElement };
}

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void;
function fakeObserver() {
  const made: {
    callback: Callback;
    options: IntersectionObserverInit | undefined;
    stopped: boolean;
  }[] = [];
  class Observer {
    record: (typeof made)[number];
    constructor(callback: Callback, options?: IntersectionObserverInit) {
      this.record = { callback, options, stopped: false };
      made.push(this.record);
    }
    observe() {}
    disconnect() {
      this.record.stopped = true;
    }
  }
  return { made, Observer: Observer as unknown as typeof IntersectionObserver };
}

describe('the Junior door entrance (JR-ART)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('plays on a first visit once 40% is in view, then remembers it for the session', () => {
    const store = memoryStore();
    const { classes, door } = fakeDoor();
    const { made, Observer } = fakeObserver();
    doorEntrance(door, store, Observer);
    expect(classes.has('seen')).toBe(false);
    expect(classes.has('play')).toBe(false);
    expect(made[0]?.options?.threshold).toBe(IN_VIEW);
    made[0]?.callback([{ isIntersecting: true, intersectionRatio: 0.2 }]);
    expect(classes.has('play')).toBe(false);
    made[0]?.callback([{ isIntersecting: true, intersectionRatio: 0.5 }]);
    expect(classes.has('play')).toBe(true);
    expect(made[0]?.stopped).toBe(true);
    expect(store.getItem(SEEN_KEY)).toBeNull();
    vi.advanceTimersByTime(PLAY_MS);
    expect(store.getItem(SEEN_KEY)).toBe('1');
  });

  it('shows the finished picture on a later load in the same session', () => {
    const store = memoryStore();
    markSeen(store);
    const { classes, door } = fakeDoor();
    const { made, Observer } = fakeObserver();
    doorEntrance(door, store, Observer);
    expect(classes.has('seen')).toBe(true);
    expect(classes.has('play')).toBe(false);
    expect(made).toHaveLength(0);
  });

  it('keeps the finished picture without storage or an observer', () => {
    const a = fakeDoor();
    doorEntrance(a.door, null, fakeObserver().Observer);
    expect(a.classes.has('seen')).toBe(true);
    const b = fakeDoor();
    doorEntrance(b.door, memoryStore(), undefined);
    expect(b.classes.has('seen')).toBe(true);
  });

  it('treats a storage that throws as seen, and never throws itself', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      }
    };
    expect(seenThisSession(broken)).toBe(true);
    expect(() => markSeen(broken)).not.toThrow();
  });
});
