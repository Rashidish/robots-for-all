import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  characterEntrance,
  IN_VIEW,
  markSeen,
  PLAY_MS,
  seenKey,
  seenThisSession,
  startEntrances
} from './entrance';

// CHAR-ENT (JR-ART's pattern): an entrance plays once per session for each place, only when 40%
// in view.
const SEEN_KEY = seenKey('jdoor');
const doorEntrance = (
  door: HTMLElement,
  store: Parameters<typeof characterEntrance>[2],
  observer: Parameters<typeof characterEntrance>[3]
) => characterEntrance(door, 'jdoor', store, observer);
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

describe('the character entrance (CHAR-ENT)', () => {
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
    markSeen(store, 'jdoor');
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
    expect(seenThisSession(broken, 'jdoor')).toBe(true);
    expect(() => markSeen(broken, 'jdoor')).not.toThrow();
  });

  it('keeps each place apart: the door having played leaves the chapter map to play', () => {
    const store = memoryStore();
    markSeen(store, 'jdoor');
    expect(seenKey('jdoor')).toBe('rfa-jdoor-seen');
    expect(seenThisSession(store, 'jdoor')).toBe(true);
    expect(seenThisSession(store, 'chapter')).toBe(false);
  });

  it('starts every picture on the page by its place', () => {
    const store = memoryStore();
    markSeen(store, 'jdoor');
    const seen: string[] = [];
    const el = (place: string) => {
      const classes = new Set(['char-ent', 'seen']);
      return {
        dataset: { charEnt: place },
        classList: {
          add: (c: string) => void classes.add(c),
          remove: (c: string) => {
            classes.delete(c);
            seen.push(`${place}:${c}`);
          }
        }
      } as unknown as HTMLElement;
    };
    const root = { querySelectorAll: () => [el('jdoor'), el('chapter')] } as unknown as ParentNode;
    const real = globalThis.sessionStorage;
    Object.defineProperty(globalThis, 'sessionStorage', { value: store, configurable: true });
    Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true });
    const { Observer } = fakeObserver();
    const saved = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = Observer;
    try {
      startEntrances(root);
    } finally {
      globalThis.IntersectionObserver = saved;
      Object.defineProperty(globalThis, 'sessionStorage', { value: real, configurable: true });
    }
    // Only the chapter map, not yet seen this session, gets ready to play.
    expect(seen).toEqual(['chapter:seen']);
  });
});
