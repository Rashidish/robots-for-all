// Voice VO-d5 (docs/specs/voice.md use case 9): the big screen's spoken countdowns. Each table's
// clock is read every second; a call is said when its time is crossed (one minute left, ten
// seconds, three, two, one, time's up), once, however many tables cross it together. Words are
// translation keys: the screen says them with a reviewed recording or the device's own voice.

import type { PageVoice } from '../voice/clip-speaker';
import type { TableNow } from './eventday';

/** What the screen page hands the big screen: the switches, reviewed phrases and language. */
export type ScreenVoice = PageVoice & { lang: string };

export const CALLOUTS = [
  { at: 60, key: 'comp_voice_minute' },
  { at: 10, key: 'comp_voice_ten' },
  { at: 3, key: 'comp_voice_three' },
  { at: 2, key: 'comp_voice_two' },
  { at: 1, key: 'comp_voice_one' },
  { at: 0, key: 'comp_voice_time' }
] as const;
export type CalloutKey = (typeof CALLOUTS)[number]['key'];

/**
 * The call to say now, given each table's seconds left a second ago and now: the most urgent one
 * crossed, or null. A table seen for the first time, or a clock that went up (a new run started),
 * says nothing, so opening the screen mid-run is quiet.
 */
export function callout(
  before: ReadonlyMap<number, number>,
  now: ReadonlyMap<number, number>
): CalloutKey | null {
  let best: { at: number; key: CalloutKey } | null = null;
  for (const [table, left] of now) {
    const was = before.get(table);
    if (was === undefined || left > was) continue;
    for (const c of CALLOUTS) {
      if (was > c.at && left <= c.at && (best === null || c.at < best.at)) best = c;
    }
  }
  return best?.key ?? null;
}

// --- Calling teams to their table (event builder EV-94, EV-VA-a; migration 0457) ----------------

/** The event's call-out settings (event_voice): the module, muted, and the moments called. */
export interface EventVoice {
  on: boolean;
  can_edit: boolean;
  muted: boolean;
  moments: string[];
}

export interface QueueCall {
  key: 'comp_voice_call_next' | 'comp_voice_call_on_deck';
  team: string;
  table: number;
}

/** Does this event call teams at all? */
export const callsTeams = (v: EventVoice | null): boolean =>
  v !== null && v.on && !v.muted && v.moments.length > 0;

/**
 * The teams to call now: each team that has just become next or on deck at a table, once per
 * run and moment (the keys kept in `seen`, which is changed). With `prime` (the screen just turned
 * Sound on) nothing is said, so the teams already waiting aren't called all at once. Breaks and
 * names waiting for a moderator (null) are never called (EV-96). Next comes before on deck.
 */
export function queueCalls(
  seen: Set<string>,
  tables: readonly TableNow[],
  moments: readonly string[],
  prime = false
): QueueCall[] {
  const out: QueueCall[] = [];
  const places = [
    { moment: 'next', key: 'comp_voice_call_next', pick: (t: TableNow) => t.next },
    { moment: 'on_deck', key: 'comp_voice_call_on_deck', pick: (t: TableNow) => t.onDeck }
  ] as const;
  for (const place of places) {
    if (!moments.includes(place.moment)) continue;
    for (const t of tables) {
      const s = place.pick(t);
      if (!s || s.kind !== 'run' || s.team === null) continue;
      const id = `${place.moment}|${t.arena}|${s.slot}|${s.starts_at}`;
      if (seen.has(id)) continue;
      seen.add(id);
      if (!prime) out.push({ key: place.key, team: s.team, table: t.arena });
    }
  }
  return out;
}

// --- Programme announcements (event builder EV-95, EV-VA-b1; migration 0461) ---------------------

/** An announcement the organiser wrote or picked (spoken_announcements). */
export interface SpokenAnnouncement {
  id: string;
  text: string;
  /** When it plays by itself, or null: only by a tap. */
  at: string | null;
  /** The organiser's last Say now. */
  tapped_at: string | null;
}

/** How long after its time (or a tap) an announcement may still be said: two minutes. */
export const ANNOUNCE_WINDOW_MS = 120_000;
/** A tap a little ahead of the screen's clock (the phone's and the screen's clocks differ). */
const AHEAD_MS = 60_000;

/**
 * The announcements to say now, in order: each whose time has come within the last two minutes,
 * and each the organiser tapped Say now in that time, once per time and tap (kept in `seen`,
 * which is changed). A screen turned on late, or a tap long ago, says nothing.
 */
export function dueAnnouncements(
  seen: Set<string>,
  list: readonly SpokenAnnouncement[],
  now: number
): string[] {
  const out: string[] = [];
  for (const a of list) {
    for (const [why, iso, ahead] of [
      ['at', a.at, 0],
      ['tap', a.tapped_at, AHEAD_MS]
    ] as const) {
      if (!iso) continue;
      const when = Date.parse(iso);
      if (Number.isNaN(when) || now < when - ahead || now > when + ANNOUNCE_WINDOW_MS) continue;
      const key = `${a.id}|${why}|${iso}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!out.includes(a.text)) out.push(a.text);
    }
  }
  return out;
}

/** Ready-made announcements the organiser picks from (EV-95); each is a translation key. */
export const ANNOUNCE_PICKS = [
  'comp_va_pick_judging',
  'comp_va_pick_prizes',
  'comp_va_pick_lunch',
  'comp_va_pick_tables',
  'comp_va_pick_viewing',
  'comp_va_pick_hall'
] as const;
