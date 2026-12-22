// Event builder EV-71 (EV-FO-b2): follow a team. On the Follow page a signed-in adult picks a team
// by its nickname; the database writes its news to their in-app inbox (migration 0379): its next
// run on a table, a scored run, its next match, how a match went, and the confirmed results. The
// note's body is a small JSON object; this reads it and puts it into words. Nicknames only: a name
// waiting for a moderator is null and shows as "Team from <school>", as on the leaderboard.

type Label = (key: string) => string;

/** A team as the Follow page lists it (event_follow_teams). */
export interface FollowTeam {
  id: string;
  name: string | null;
  school: string | null;
  following: boolean;
}

interface NoteBase {
  /** The event, for the link to its Follow page. */
  c: string;
  name: string | null;
  school: string | null;
}
export type TeamNote = NoteBase &
  (
    | { n: 'run'; run: number | null; table: number; at: string }
    | {
        n: 'result';
        run: number;
        ms: number | null;
        penalties: number;
        dnf: boolean;
        points: number | null;
      }
    | { n: 'match'; round: number; stage: string }
    | {
        n: 'match_result';
        round: number;
        stage: string;
        outcome: 'won' | 'lost' | 'draw' | 'bye';
        mine: number | null;
        theirs: number | null;
      }
    | { n: 'confirmed' }
  );

/** The most teams one adult follows in one event, as the database keeps it. */
export const TEAM_FOLLOWS_MAX = 10;

/** A team's name, or "Team from <school>" while its name waits for a moderator. */
export function teamLabel(x: { name: string | null; school: string | null }, t: Label): string {
  if (x.name) return x.name;
  return x.school ? `${t('comp_board_team_from')} ${x.school}` : t('comp_board_team');
}

const NOTES = new Set(['run', 'result', 'match', 'match_result', 'confirmed']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The note in a message's body, or null when it isn't one. */
export function parseTeamNote(body: string): TeamNote | null {
  try {
    const x = JSON.parse(body) as Record<string, unknown>;
    if (typeof x !== 'object' || x === null) return null;
    if (typeof x.c !== 'string' || !UUID.test(x.c)) return null;
    if (typeof x.n !== 'string' || !NOTES.has(x.n)) return null;
    return { name: null, school: null, ...x } as TeamNote;
  } catch {
    return null;
  }
}

/** A scored run in words: points, else the time and penalties, or "not finished". */
function runResult(x: Extract<TeamNote, { n: 'result' }>, t: Label, fill: Fill): string {
  if (x.points !== null && x.points !== undefined) return `${x.points} ${t('comp_board_points')}`;
  if (x.dnf || x.ms === null) return t('comp_board_not_finished');
  const time = `${(x.ms / 1000).toFixed(1)} s`;
  return x.penalties > 0
    ? `${time} · ${fill('comp_follow_team_penalties', { n: x.penalties })}`
    : time;
}

type Fill = (key: string, vars: Record<string, string | number>) => string;

/** The note in words, for the inbox. */
export function teamNoteText(
  note: TeamNote,
  t: Label,
  fill: Fill,
  time: (iso: string) => string
): string {
  const team = teamLabel(note, t);
  switch (note.n) {
    case 'run':
      return fill('parent_team_run', {
        team,
        run: note.run ?? '',
        table: note.table,
        time: time(note.at)
      });
    case 'result':
      return fill('parent_team_result', { team, run: note.run, result: runResult(note, t, fill) });
    case 'match':
      return fill(note.stage === 'group' ? 'parent_team_match_group' : 'parent_team_match', {
        team,
        round: note.round
      });
    case 'match_result':
      return fill(`parent_team_match_${note.outcome}`, {
        team,
        round: note.round,
        mine: note.mine ?? 0,
        theirs: note.theirs ?? 0
      });
    case 'confirmed':
      return fill('parent_team_confirmed', { team });
  }
}

/** The event's Follow page, from a note. */
export const followHref = (note: TeamNote, prefix = '') =>
  `${prefix}/competitions/follow/?c=${encodeURIComponent(note.c)}`;
