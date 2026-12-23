// Event builder EV-82 (EV-ME-c1): notices to a team's adults. The team's teachers and coaches and
// each member's parent get *On deck*, *You're next* and a day-before notice in their in-app inbox
// (migration 0404). The note's body is a small JSON object; this reads it and puts it into words.
// Nicknames only: the team's name, or "Team from <school>" while it waits for a moderator.
import { teamLabel } from './follow-team';

type Label = (key: string) => string;
type Fill = (key: string, vars: Record<string, string | number>) => string;

interface NoteBase {
  /** The event. */
  c: string;
  name: string | null;
  school: string | null;
  /** The adult is one of the team's teachers or coaches (they hold the team pass). */
  staff: boolean;
  table: number;
  /** The planned start of the run (ISO). */
  at: string;
}
export type SlotNote = NoteBase &
  (
    | { n: 'on_deck' | 'next'; run: number }
    | { n: 'day_before'; arrive: number; inspect: number | null }
  );

const NOTES = new Set(['on_deck', 'next', 'day_before']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The note in a message's body, or null when it isn't one. */
export function parseSlotNote(body: string): SlotNote | null {
  try {
    const x = JSON.parse(body) as Record<string, unknown>;
    if (typeof x !== 'object' || x === null) return null;
    if (typeof x.c !== 'string' || !UUID.test(x.c)) return null;
    if (typeof x.n !== 'string' || !NOTES.has(x.n)) return null;
    if (typeof x.at !== 'string' || Number.isNaN(Date.parse(x.at))) return null;
    if (typeof x.table !== 'number') return null;
    return { name: null, school: null, staff: false, ...x } as SlotNote;
  } catch {
    return null;
  }
}

/** A time some minutes before the run, as an ISO string. */
export const minutesBefore = (iso: string, mins: number) =>
  new Date(Date.parse(iso) - mins * 60_000).toISOString();

/** The note in words, for the inbox: one or two sentences. */
export function slotNoteText(
  note: SlotNote,
  t: Label,
  fill: Fill,
  time: (iso: string) => string,
  day: (iso: string) => string
): string[] {
  const team = teamLabel(note, t);
  if (note.n !== 'day_before') {
    return [
      fill(note.n === 'next' ? 'parent_slot_next' : 'parent_slot_on_deck', {
        team,
        run: note.run,
        table: note.table,
        time: time(note.at)
      })
    ];
  }
  const lines = [
    fill('parent_slot_day_before', {
      team,
      day: day(note.at),
      table: note.table,
      time: time(note.at)
    }),
    fill('parent_slot_arrive', { time: time(minutesBefore(note.at, note.arrive)) })
  ];
  if (note.inspect !== null && note.inspect !== undefined)
    lines.push(fill('parent_slot_inspect', { time: time(minutesBefore(note.at, note.inspect)) }));
  lines.push(t(note.staff ? 'parent_slot_pass_staff' : 'parent_slot_pass_parent'));
  return lines;
}

/** Where the note links to: the team pass for its staff, else My event's Follow page. */
export const slotHref = (note: SlotNote, prefix = '') =>
  note.staff && note.n === 'day_before'
    ? `${prefix}/competitions/passes/`
    : `${prefix}/competitions/follow/?c=${encodeURIComponent(note.c)}`;
