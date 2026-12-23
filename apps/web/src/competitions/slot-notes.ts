// Event builder EV-82 (EV-ME-c): notices to the team's adults. The team's teachers and coaches and
// each member's parent get *On deck*, *You're next* and a day-before notice (the first planned
// run and its table, the arrival and inspection times, and the team's pass for those who hold
// it) in their in-app inbox, and by email (migration 0395). The note's body is a small JSON
// object; this reads it and puts it into words. Nicknames only: a name waiting for a moderator is
// null and shows as "Team from <school>", as on the leaderboard. Counted in teams (EV-83): the
// only clock time is the programme's planned time, labelled planned.
import { teamLabel } from './follow-team';

type Label = (key: string) => string;
type Fill = (key: string, vars: Record<string, string | number>) => string;

interface NoteBase {
  /** The event, for the links. */
  c: string;
  name: string | null;
  school: string | null;
  table: number;
}
export type SlotNote = NoteBase &
  (
    | { n: 'on_deck' | 'next'; run: number; before: number }
    | {
        n: 'day_before';
        at: string;
        arrive: string | null;
        inspection: string | null;
        venue: string | null;
        /** This adult holds the team's event pass (its teachers and coaches). */
        pass: boolean;
      }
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
    if (typeof x.table !== 'number') return null;
    if (x.n === 'day_before' && typeof x.at !== 'string') return null;
    return {
      name: null,
      school: null,
      arrive: null,
      inspection: null,
      venue: null,
      pass: false,
      ...x
    } as SlotNote;
  } catch {
    return null;
  }
}

/** The note in words, for the inbox. */
export function slotNoteText(
  note: SlotNote,
  t: Label,
  fill: Fill,
  time: (iso: string) => string
): string[] {
  const team = teamLabel(note, t);
  if (note.n !== 'day_before')
    return [
      note.n === 'on_deck'
        ? fill('parent_slot_on_deck', { team, table: note.table, n: note.before })
        : fill('parent_slot_next', { team, table: note.table })
    ];
  const lines = [fill('parent_slot_day_before', { team, table: note.table, time: time(note.at) })];
  if (note.venue) lines.push(fill('parent_slot_venue', { venue: note.venue }));
  if (note.arrive) lines.push(fill('parent_slot_arrive', { time: time(note.arrive) }));
  if (note.inspection) lines.push(fill('parent_slot_inspection', { time: time(note.inspection) }));
  lines.push(t(note.pass ? 'parent_slot_pass' : 'parent_slot_pass_teacher'));
  return lines;
}

/** Where the note links to: the team's pass for those who hold it, else the Follow page. */
export const slotHref = (note: SlotNote, prefix = '') =>
  note.n === 'day_before' && note.pass
    ? `${prefix}/competitions/passes/`
    : `${prefix}/competitions/follow/?c=${encodeURIComponent(note.c)}`;
