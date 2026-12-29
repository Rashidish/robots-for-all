import { describe, expect, it } from 'vitest';
import { IN_VIEW, markSeen, seenKey, seenThisSession, ticketDraw } from './ticket-draw';

// Owner review 2: the ticket art draws in as each ticket scrolls into view, once per session.
function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v)
  };
}

function fakeArt() {
  const attrs = new Map([['data-draw', 'done']]);
  return {
    getAttribute: (k: string) => attrs.get(k) ?? null,
    setAttribute: (k: string, v: string) => void attrs.set(k, v)
  } as unknown as Element;
}

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void;
function fakeObserver() {
  const made: {
    callback: Callback;
    options: IntersectionObserverInit | undefined;
    watched: Set<Element>;
  }[] = [];
  class Observer {
    record: (typeof made)[number];
    constructor(callback: Callback, options?: IntersectionObserverInit) {
      this.record = { callback, options, watched: new Set() };
      made.push(this.record);
    }
    observe(el: Element) {
      this.record.watched.add(el);
    }
    unobserve(el: Element) {
      this.record.watched.delete(el);
    }
  }
  return { made, Observer: Observer as unknown as typeof IntersectionObserver };
}

describe('the ticket draw-in', () => {
  it('hides the lines, then plays each ticket as it comes into view', () => {
    const store = memoryStore();
    const [a, b] = [fakeArt(), fakeArt()];
    const { made, Observer } = fakeObserver();
    ticketDraw([a, b], '/lessons/', store, Observer);
    expect(a.getAttribute('data-draw')).toBe('wait');
    expect(b.getAttribute('data-draw')).toBe('wait');
    expect(made[0]?.options?.threshold).toBe(IN_VIEW);
    made[0]?.callback([
      { target: a, isIntersecting: true },
      { target: b, isIntersecting: false }
    ]);
    expect(a.getAttribute('data-draw')).toBe('play');
    expect(b.getAttribute('data-draw')).toBe('wait');
    expect(made[0]?.watched.has(a)).toBe(false);
    expect(seenThisSession(store, '/lessons/')).toBe(true);
    expect(seenThisSession(store, '/lessons/p1-crank-01/')).toBe(false);
  });

  it('leaves the finished picture once seen, without IntersectionObserver or storage', () => {
    const store = memoryStore();
    markSeen(store, '/lessons/');
    const art = fakeArt();
    ticketDraw([art], '/lessons/', store, fakeObserver().Observer);
    ticketDraw([art], '/x/', memoryStore(), undefined);
    ticketDraw([art], '/y/', null, fakeObserver().Observer);
    expect(art.getAttribute('data-draw')).toBe('done');
    const throwing = {
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => undefined
    };
    expect(seenThisSession(throwing, '/')).toBe(true);
    expect(seenKey('/a/')).toBe('rfa-ticket-art:/a/');
  });
});

describe('lesson tickets (app pages revamp v1.1)', () => {
  it('uses the journey, or the level in capitals, never the title', async () => {
    const { ticketJourney } = await import('./ticket');
    expect(ticketJourney('BOX → CAR', 'Builder')).toBe('BOX → CAR');
    expect(ticketJourney(null, 'Builder')).toBe('BUILDER');
    expect(ticketJourney('  ', 'Maker')).toBe('MAKER');
  });

  it("prefers the lesson's own art, then works one out", async () => {
    const { ticketArt } = await import('./ticket');
    const base = {
      id: 'p1-x-01',
      phase: 1,
      mechanism: 'lever',
      machines: [],
      world: null,
      hardware: 'none'
    };
    expect(ticketArt({ ...base, art: 'gears' })).toBe('gears');
    expect(ticketArt(base)).toBe('mpho');
    expect(ticketArt({ ...base, world: 'line' })).toBe('follower');
  });

  it('says what you need from the first two parts, without their notes', async () => {
    const { needLine } = await import('./ticket');
    expect(needLine(['small box (tea box)', 'straw', 'glue'])).toBe('Small box and straw');
    expect(needLine(['a cardboard box'])).toBe('A cardboard box');
    expect(needLine([])).toBe('');
  });
});
