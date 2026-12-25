import { describe, expect, it } from 'vitest';
import {
  ANNOUNCE_PICKS,
  ANNOUNCE_WINDOW_MS,
  callout,
  callsTeams,
  dueAnnouncements,
  queueCalls
} from './callouts';
import type { Slot, TableNow } from './eventday';

const m = (...pairs: [number, number][]) => new Map(pairs);

describe('big screen countdowns (VO-d5)', () => {
  it('says each call once as its time is crossed', () => {
    expect(callout(m([1, 61]), m([1, 60]))).toBe('comp_voice_minute');
    expect(callout(m([1, 60]), m([1, 59]))).toBeNull();
    expect(callout(m([1, 11]), m([1, 10]))).toBe('comp_voice_ten');
    expect(callout(m([1, 4]), m([1, 3]))).toBe('comp_voice_three');
    expect(callout(m([1, 3]), m([1, 2]))).toBe('comp_voice_two');
    expect(callout(m([1, 2]), m([1, 1]))).toBe('comp_voice_one');
    expect(callout(m([1, 1]), m([1, 0]))).toBe('comp_voice_time');
  });

  it('a slow second still says the most urgent call crossed', () => {
    expect(callout(m([1, 12]), m([1, 2]))).toBe('comp_voice_two');
  });

  it('several tables crossing together say it once; quiet on first sight or a new run', () => {
    expect(callout(m([1, 61], [2, 61]), m([1, 60], [2, 60]))).toBe('comp_voice_minute');
    expect(callout(m(), m([1, 5]))).toBeNull();
    expect(callout(m([1, 0]), m([1, 180]))).toBeNull();
  });
});

describe('calling teams to their table (EV-94)', () => {
  const slot = (n: number, team: string | null, kind: 'run' | 'break' = 'run'): Slot => ({
    arena: 1,
    slot: n,
    starts_at: `2027-03-06T08:0${n}:00Z`,
    kind,
    run: kind === 'run' ? 1 : null,
    team
  });
  const table = (arena: number, next: Slot | null, onDeck: Slot | null): TableNow => ({
    arena,
    now: null,
    next: next && { ...next, arena },
    onDeck: onDeck && { ...onDeck, arena },
    secondsLeft: 30
  });

  it('calls a team once when it becomes next or on deck, next first', () => {
    const seen = new Set<string>();
    const both = ['on_deck', 'next'];
    expect(queueCalls(seen, [table(3, slot(1, 'Rhino Rangers'), slot(2, 'Owls'))], both)).toEqual([
      { key: 'comp_voice_call_next', team: 'Rhino Rangers', table: 3 },
      { key: 'comp_voice_call_on_deck', team: 'Owls', table: 3 }
    ]);
    expect(queueCalls(seen, [table(3, slot(1, 'Rhino Rangers'), slot(2, 'Owls'))], both)).toEqual(
      []
    );
    // The queue moves on: Owls are next, Bees on deck.
    expect(queueCalls(seen, [table(3, slot(2, 'Owls'), slot(3, 'Bees'))], both)).toEqual([
      { key: 'comp_voice_call_next', team: 'Owls', table: 3 },
      { key: 'comp_voice_call_on_deck', team: 'Bees', table: 3 }
    ]);
  });

  it('keeps to the moments chosen, says nothing while priming, and skips breaks and unchecked names', () => {
    const seen = new Set<string>();
    expect(
      queueCalls(seen, [table(1, slot(1, 'A team'), slot(2, 'B team'))], ['next'], true)
    ).toEqual([]);
    expect(queueCalls(seen, [table(1, slot(1, 'A team'), slot(2, 'B team'))], ['next'])).toEqual(
      []
    );
    expect(queueCalls(seen, [table(1, slot(2, 'B team'), slot(3, 'C team'))], ['next'])).toEqual([
      { key: 'comp_voice_call_next', team: 'B team', table: 1 }
    ]);
    expect(
      queueCalls(
        new Set(),
        [table(1, slot(4, null), slot(5, 'Break', 'break'))],
        ['next', 'on_deck']
      )
    ).toEqual([]);
  });

  it('calls only when the module is on, not muted and a moment is chosen', () => {
    const v = { on: true, can_edit: false, muted: false, moments: ['next'] };
    expect(callsTeams(v)).toBe(true);
    expect(callsTeams({ ...v, muted: true })).toBe(false);
    expect(callsTeams({ ...v, on: false })).toBe(false);
    expect(callsTeams({ ...v, moments: [] })).toBe(false);
    expect(callsTeams(null)).toBe(false);
  });
});

describe('programme announcements (EV-95)', () => {
  const T = Date.parse('2027-03-06T10:00:00Z');
  const a = (id: string, at: string | null, tapped: string | null = null) => ({
    id,
    text: `Text ${id}`,
    at,
    tapped_at: tapped
  });

  it('says a timed announcement once, from its time for two minutes', () => {
    const seen = new Set<string>();
    const list = [a('1', '2027-03-06T10:00:00Z'), a('2', '2027-03-06T10:05:00Z')];
    expect(dueAnnouncements(seen, list, T - 1000)).toEqual([]);
    expect(dueAnnouncements(seen, list, T + 1000)).toEqual(['Text 1']);
    expect(dueAnnouncements(seen, list, T + 2000)).toEqual([]);
    // Turned on long after its time: quiet.
    expect(dueAnnouncements(new Set(), list, T + ANNOUNCE_WINDOW_MS + 1)).toEqual([]);
  });

  it('says a tapped one again for each new tap, even a little ahead of the clock', () => {
    const seen = new Set<string>();
    expect(dueAnnouncements(seen, [a('3', null, '2027-03-06T10:00:30Z')], T)).toEqual(['Text 3']);
    expect(dueAnnouncements(seen, [a('3', null, '2027-03-06T10:00:30Z')], T + 5000)).toEqual([]);
    expect(dueAnnouncements(seen, [a('3', null, '2027-03-06T10:01:00Z')], T + 61_000)).toEqual([
      'Text 3'
    ]);
    // Timed and tapped at once: said once.
    expect(
      dueAnnouncements(new Set(), [a('4', '2027-03-06T10:00:00Z', '2027-03-06T10:00:00Z')], T)
    ).toEqual(['Text 4']);
  });

  it('offers picks that are translation keys', () => {
    expect(ANNOUNCE_PICKS.every((k) => k.startsWith('comp_va_pick_'))).toBe(true);
  });
});
