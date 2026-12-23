// Event builder EV-82 (EV-ME-c): notices to the team's adults, by email (migration 0395). The
// database writes each note to the adult's in-app inbox as a small JSON object (the event, the
// team's nickname or school, the table, the run or the planned times) and queues it by email
// only; this puts it into words for the email, as the inbox does (apps/web
// src/competitions/slot-notes.ts). Nicknames only; never a learner's name.

type Words = (key: string) => string;

interface SlotNote {
  n: 'on_deck' | 'next' | 'day_before';
  name?: string | null;
  school?: string | null;
  table?: number;
  before?: number;
  at?: string;
  arrive?: string | null;
  inspection?: string | null;
  venue?: string | null;
  pass?: boolean;
}

const fill = (text: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), text);

/** A time at the venue (South Africa), with the day for the day-before notice. */
const venueTime = (iso: string, withDay: boolean) =>
  new Date(iso).toLocaleString('en-ZA', {
    ...(withDay ? { weekday: 'short', day: 'numeric', month: 'short' } : {}),
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Johannesburg'
  });

/** The note in words, or the plain "news about a team" line when it can't be read. */
export function slotNoteEmail(body: string, w: Words): string {
  let x: SlotNote;
  try {
    x = JSON.parse(body) as SlotNote;
  } catch {
    return w('parent_slot_unknown');
  }
  const team = x.name
    ? x.name
    : x.school
      ? `${w('comp_board_team_from')} ${x.school}`
      : w('comp_board_team');
  const table = x.table ?? '';
  if (x.n === 'on_deck') return fill(w('parent_slot_on_deck'), { team, table, n: x.before ?? 0 });
  if (x.n === 'next') return fill(w('parent_slot_next'), { team, table });
  if (x.n !== 'day_before' || !x.at) return w('parent_slot_unknown');
  const lines = [fill(w('parent_slot_day_before'), { team, table, time: venueTime(x.at, true) })];
  if (x.venue) lines.push(fill(w('parent_slot_venue'), { venue: x.venue }));
  if (x.arrive) lines.push(fill(w('parent_slot_arrive'), { time: venueTime(x.arrive, true) }));
  if (x.inspection)
    lines.push(fill(w('parent_slot_inspection'), { time: venueTime(x.inspection, true) }));
  lines.push(w(x.pass ? 'parent_slot_pass' : 'parent_slot_pass_teacher'));
  return lines.join('\n');
}
