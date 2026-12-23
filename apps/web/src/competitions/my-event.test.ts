// My event (EV-80, EV-83, EV-84): where the team stands counted in teams, the programme's filter,
// and the copy kept on the phone for "as at".
import { describe, expect, it } from 'vitest';
import {
  filterChoices,
  filterSlots,
  idFrom,
  keepMyEvent,
  keptMyEvent,
  loadMyEvent,
  type MyEvent,
  type NextSlot,
  noFilter,
  type ProgrammeSlot,
  standing,
  watchHref
} from './my-event';

const next = (before: number): NextSlot => ({
  arena: 1,
  slot: 4,
  run: 1,
  planned: '2026-12-23T09:00:00Z',
  before,
  runs_left: 2
});
const slot = (arena: number, mine: boolean, category: string | null): ProgrammeSlot => ({
  arena,
  slot: 1,
  kind: 'run',
  run: 1,
  planned: '2026-12-23T09:00:00Z',
  mine,
  team: mine ? 'Ants' : null,
  category,
  done: false
});
const ID = '0f5c1f0e-9a1b-4c2d-8e3f-123456789abc';
const event = (id = ID): MyEvent => ({
  id,
  name: 'Robot Day',
  venue: 'Hall A',
  day_name: null,
  on_deck: 3,
  confirmed: false,
  team: { id: 't', name: 'Ants', category: '4-6' },
  next: next(2),
  programme: false,
  slots: [],
  watch: []
});
const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v)
  };
};

describe('where the team stands (EV-83)', () => {
  it('counts in teams: your turn, next with one before, on deck, later, done', () => {
    expect(standing(next(0), 3)).toBe('turn');
    expect(standing(next(1), 3)).toBe('next');
    expect(standing(next(2), 3)).toBe('on_deck');
    expect(standing(next(3), 3)).toBe('on_deck');
    expect(standing(next(4), 3)).toBe('later');
    expect(standing(next(4), 5)).toBe('on_deck');
    expect(standing(null, 3)).toBe('done');
  });
});

describe('the programme filter (EV-80)', () => {
  const slots = [slot(1, false, '4-6'), slot(2, true, '4-6'), slot(2, false, '7-9')];
  it('filters by table, category and my team', () => {
    expect(filterSlots(slots, noFilter())).toHaveLength(3);
    expect(filterSlots(slots, { ...noFilter(), arena: 2 })).toHaveLength(2);
    expect(filterSlots(slots, { ...noFilter(), category: '7-9' })).toHaveLength(1);
    expect(filterSlots(slots, { ...noFilter(), mine: true })).toEqual([slots[1]]);
  });
  it('offers the tables and categories there are', () => {
    expect(filterChoices(slots)).toEqual({ arenas: [1, 2], categories: ['4-6', '7-9'] });
  });
});

describe('addresses', () => {
  it('reads ids and builds the Watch link with the pin', () => {
    expect(idFrom(`?c=${ID}`, 'c')).toBe(ID);
    expect(idFrom('?c=nope', 'c')).toBeNull();
    expect(idFrom(`?c=x&pin=${ID.toUpperCase()}`, 'pin')).toBe(ID);
    expect(watchHref('a', ID)).toBe(`/competitions/follow/?c=a&pin=${ID}`);
  });
});

describe('offline (EV-84)', () => {
  it('keeps the last copy per learner and gives it back with its time', async () => {
    const store = memory();
    keepMyEvent(store, 'kid', event(), 1000);
    expect(keptMyEvent(store, 'kid', ID)).toEqual({ at: 1000, value: event() });
    expect(keptMyEvent(store, 'other-kid', ID)).toBeNull();
    const offline = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    expect(await loadMyEvent(ID, 'kid', 'token', store, offline)).toEqual({
      event: event(),
      asAt: 1000
    });
    expect(await loadMyEvent(ID, 'other-kid', 'token', store, offline)).toEqual({
      event: null,
      asAt: null
    });
  });
  it('keeps a fresh copy when online', async () => {
    const store = memory();
    const online = (() =>
      Promise.resolve(new Response(JSON.stringify(event())))) as unknown as typeof fetch;
    const got = await loadMyEvent(ID, 'kid', 'token', store, online);
    expect(got.asAt).toBeNull();
    expect(keptMyEvent(store, 'kid', ID)?.value.name).toBe('Robot Day');
  });
  it('keeps eight events at most', () => {
    const store = memory();
    for (let i = 0; i < 10; i++) keepMyEvent(store, 'kid', event(`e${String(i)}`), i);
    expect(keptMyEvent(store, 'kid', 'e0')).toBeNull();
    expect(keptMyEvent(store, 'kid', 'e9')?.at).toBe(9);
  });
});
