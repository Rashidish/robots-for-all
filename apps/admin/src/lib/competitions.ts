// Competitions → Official (competitions spec CP-1, CPT-3): the form for an official competition,
// checked here before the database checks it again. Official competitions are always public and
// open to every learner; times are South African time.

export const FORMATS = [
  'sim_challenge',
  'season_run',
  'maze_day',
  'robot_timed',
  'robot_showcase',
  'robot_match',
  'robot_missions'
] as const;
/** Real-robot formats (CPT-4) have no world: judges score them at the venue. */
export const isRobot = (f: string): boolean =>
  f === 'robot_timed' || f === 'robot_showcase' || f === 'robot_match' || f === 'robot_missions';
export const BRACKETS = ['R-3', '4-6', '7-9', 'adults', 'teachers', 'no_fee'] as const;
export type Format = (typeof FORMATS)[number];

export interface OfficialArgs {
  p_id: string | null;
  p_name: string;
  p_description: string | null;
  p_format: Format;
  p_world: string | null;
  p_brackets: string[];
  p_opens: string;
  p_closes: string;
  p_team_min: number;
  p_team_max: number;
  p_max_attempts: number;
}

/** A datetime-local value ("2026-12-10T09:00") in South African time, as an ISO time. */
export const saTime = (local: string): string | null =>
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ? `${local}:00+02:00` : null;

/** An ISO time as a datetime-local value in South African time. */
export const saLocal = (iso: string): string =>
  new Date(Date.parse(iso) + 2 * 3_600_000).toISOString().slice(0, 16);

const int = (v: FormDataEntryValue | null, fallback: number) => {
  const n = Number(v ?? fallback);
  return Number.isInteger(n) ? n : NaN;
};

/** The arguments for save_official_competition, or the problems with the form. */
export function officialArgs(
  form: FormData,
  worlds: ReadonlySet<string>,
  seasons: ReadonlySet<string>
): { args: OfficialArgs } | { problems: string[] } {
  const problems: string[] = [];
  const name = String(form.get('name') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  const format = String(form.get('format') ?? '') as Format;
  const world = String(form.get('world') ?? '').trim();
  const brackets = form.getAll('brackets').map(String);
  const opens = saTime(String(form.get('opens') ?? ''));
  const closes = saTime(String(form.get('closes') ?? ''));
  const teamMin = int(form.get('team_min'), 1);
  const teamMax = int(form.get('team_max'), 1);
  const attempts = int(form.get('attempts'), 5);
  if (name.length < 3 || name.length > 80) problems.push('A name has 3 to 80 letters.');
  if (description.length > 600) problems.push('A description has at most 600 letters.');
  if (!FORMATS.includes(format)) problems.push('Choose a format.');
  else if (!isRobot(format) && !(format === 'season_run' ? seasons : worlds).has(world))
    problems.push(format === 'season_run' ? 'Choose a season.' : 'Choose a world or course.');
  if (brackets.length === 0 || !brackets.every((b) => (BRACKETS as readonly string[]).includes(b)))
    problems.push('Choose at least one bracket.');
  if (!opens || !closes) problems.push('Give the opening and closing times.');
  else if (Date.parse(opens) >= Date.parse(closes)) problems.push('It must open before it closes.');
  if (!(teamMin >= 1 && teamMax <= 4 && teamMin <= teamMax))
    problems.push('Team size is 1 to 4, the smallest no bigger than the largest.');
  if (!(attempts >= 1 && attempts <= 20)) problems.push('Tries are 1 to 20.');
  if (problems.length > 0) return { problems };
  const id = String(form.get('id') ?? '');
  return {
    args: {
      p_id: /^[0-9a-f-]{36}$/.test(id) ? id : null,
      p_name: name,
      p_description: description || null,
      p_format: format,
      p_world: isRobot(format) ? null : world,
      p_brackets: brackets,
      p_opens: opens ?? '',
      p_closes: closes ?? '',
      p_team_min: teamMin,
      p_team_max: teamMax,
      p_max_attempts: attempts
    }
  };
}

/** World and season ids from the English words (world_<id>_name, season_<id>_name). */
export function contentIds(words: Record<string, string>): {
  worlds: Map<string, string>;
  seasons: Map<string, string>;
} {
  const worlds = new Map<string, string>();
  const seasons = new Map<string, string>();
  for (const [key, value] of Object.entries(words)) {
    const w = /^world_([a-z0-9_]+)_name$/.exec(key);
    if (w?.[1]) worlds.set(w[1].replaceAll('_', '-'), value);
    const s = /^season_([a-z0-9_]+)_name$/.exec(key);
    if (s?.[1]) seasons.set(s[1].replaceAll('_', '-'), value);
  }
  return { worlds, seasons };
}
