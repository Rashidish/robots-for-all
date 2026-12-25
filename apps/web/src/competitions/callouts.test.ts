import { describe, expect, it } from 'vitest';
import { callout, callsTeams, dueAnnouncements, queueCalls } from './callouts';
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
  const T = Date.parse('2027-03-06T12:00:00Z');
  const iso = (ms: number) => new Date(ms).toISOString();
  const voice = (
    announcements: { id: string; body: string; at: string | null; tapped_at: string | null }[],
    muted = false
  ) => ({
    on: true,
    can_edit: false,
    muted,
    moments: ['next'],
    announcements
  });

  it('says one when its time comes or the organiser taps Play now, once each', () => {
    const seen = new Set<string>();
    const v = voice([
      { id: 'a', body: 'Prize giving starts at 14:00.', at: iso(T + 30_000), tapped_at: null },
      { id: 'b', body: 'Lunch until 13:00.', at: null, tapped_at: null }
    ]);
    expect(dueAnnouncements(seen, v, T)).toEqual([]);
    expect(dueAnnouncements(seen, v, T + 31_000)).toEqual(['Prize giving starts at 14:00.']);
    expect(dueAnnouncements(seen, v, T + 32_000)).toEqual([]);
    const tapped = voice([
      { id: 'a', body: 'Prize giving starts at 14:00.', at: iso(T + 30_000), tapped_at: null },
      { id: 'b', body: 'Lunch until 13:00.', at: null, tapped_at: iso(T + 40_000) }
    ]);
    expect(dueAnnouncements(seen, tapped, T + 55_000)).toEqual(['Lunch until 13:00.']);
    // Tapped again: said again.
    const again = voice([
      { id: 'b', body: 'Lunch until 13:00.', at: null, tapped_at: iso(T + 80_000) }
    ]);
    expect(dueAnnouncements(seen, again, T + 85_000)).toEqual(['Lunch until 13:00.']);
  });

  it('says nothing while priming, muted, or long after its time', () => {
    const v = voice([
      { id: 'a', body: 'Judging closes in 10 minutes.', at: iso(T), tapped_at: iso(T) }
    ]);
    const seen = new Set<string>();
    expect(dueAnnouncements(seen, v, T + 5_000, true)).toEqual([]);
    expect(dueAnnouncements(seen, v, T + 6_000)).toEqual([]);
    expect(dueAnnouncements(new Set(), voice(v.announcements, true), T + 5_000)).toEqual([]);
    expect(dueAnnouncements(new Set(), v, T + 5 * 60_000)).toEqual([]);
    expect(dueAnnouncements(new Set(), v, T + 1_000)).toEqual(['Judging closes in 10 minutes.']);
  });
});
