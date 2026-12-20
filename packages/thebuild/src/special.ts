// The Build · special edition (docs/specs/the-build.md TB-21, hand-off §2b): four A5 pages after a
// big event, out within three days. One language of it as fixed slots, saved in the issue's
// `learners` column like the monthly edition (an issue with special > 0 holds this shape). The
// results, the winning run and the record come from the competition (automatic, TB-i2); the story,
// the quote, the judges' notes and the next challenge are marketing's. No dependencies.
import { length, linkOk, type Picture, MAX_ISSUE_BYTES, MAX_PICTURE_BYTES } from './issue';

/** One row of the results table, exactly as the public leaderboard shows it. */
export interface ResultRow {
  rank: number;
  /** The team's nickname, or "Learner from <school>" when its nickname is hidden. */
  team: string;
  /** School or club. */
  where: string;
  /** "0:41.2", or empty for an event scored on points only. */
  time: string;
  points: string;
}

export interface Special {
  kind: 'special';
  event: {
    name: string;
    /** YYYY-MM-DD: the day of the event. */
    date: string;
    /** A published world in content/worlds. */
    world: string;
    /**
     * The competition the results come from, and its bracket ("4-6"); the approval check compares
     * the results with that bracket of its public leaderboard (TB-i2b). Null until drafted.
     */
    competition?: string | null;
    bracket?: string | null;
  };
  cover: { line: string; deck: string };
  story: {
    headline: string;
    standfirst: string;
    /** Paragraphs separated by a blank line; the first opens with a drop cap. */
    body: string;
    /** Four big numbers (teams, missions, winning margin, one more). */
    numbers: { value: string; label: string }[];
    /** A team's words, with its nickname only. */
    quote: string;
    quoteBy: string;
    /** The judges' notes as three tips learners can use. */
    tips: string[];
  };
  run: {
    missions: string[];
    /** The scoring rule in one line. */
    scoring: string;
    /** The world's size and the winner's run in world units, from the replay (TB-i2). */
    size: { w: number; h: number } | null;
    trail: { x: number; y: number }[];
    results: ResultRow[];
  };
  back: {
    /** The record to beat on the same world, from the leaderboard, or null. */
    record: string | null;
    /** Every team, by nickname (or "Learner from <school>"). */
    teams: string[];
    next: { headline: string; deck: string; link: { label: string; href: string } | null };
  };
}

export const SPECIAL_LIMITS = {
  eventName: 36,
  coverLine: 28,
  deck: 120,
  headline: 40,
  standfirst: 120,
  body: 900,
  numberValue: 8,
  numberLabel: 24,
  quote: 110,
  quoteBy: 16,
  tip: 90,
  mission: 40,
  scoring: 90,
  team: 30,
  where: 30,
  time: 8,
  points: 6,
  record: 34,
  nextHeadline: 30,
  linkLabel: 60
} as const;

export const SPECIAL_COUNTS = {
  numbers: 4,
  tips: 3,
  missions: 4,
  results: 12,
  teams: 40,
  trail: 400
} as const;

/** A team named only by a hidden nickname (TB-21): "Learner from <school>". */
export const hiddenTeam = (where: string) => (where ? `Learner from ${where}` : 'A learner');

/** One row of a competition's public leaderboard (competition_leaderboard, CPT-3). */
export interface LeaderRow {
  bracket: string;
  place: number;
  kind: 'team' | 'learner' | 'adult';
  name: string | null;
  organisation: string | null;
  time_ms: number | null;
  score: number | null;
}

/** "0:06.2" from milliseconds (the same clock as the monthly issue's records). */
export function clock(ms: number): string {
  const tenths = Math.round(ms / 100);
  const m = Math.floor(tenths / 600);
  const s = (tenths % 600) / 10;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

/**
 * The name a leaderboard row goes by in the magazine: a team's name; a learner, or a team whose
 * name waits for a moderator, as "Learner from <school>" (a learner's own nickname never appears
 * in the magazine, TB-3); an adult as "An adult from <school>".
 */
export function rowName(r: LeaderRow): string {
  const where = r.organisation ?? '';
  if (r.kind === 'team' && r.name) return r.name;
  if (r.kind === 'adult') return where ? `An adult from ${where}` : 'An adult';
  return hiddenTeam(where);
}

/** The results table for one bracket, exactly as the leaderboard places it (at most 12 rows). */
export function resultsFrom(rows: readonly LeaderRow[], bracket: string): ResultRow[] {
  return rows
    .filter((r) => r.bracket === bracket)
    .sort((a, b) => a.place - b.place)
    .slice(0, SPECIAL_COUNTS.results)
    .map((r) => ({
      rank: r.place,
      team: rowName(r),
      where: r.organisation ?? '',
      time: r.time_ms === null ? '' : clock(r.time_ms),
      points: r.score === null ? '' : String(r.score)
    }));
}

/** Every team in the bracket for "Well done, every team", in leaderboard order, once each. */
export function teamsFrom(rows: readonly LeaderRow[], bracket: string): string[] {
  const names = rows
    .filter((r) => r.bracket === bracket)
    .sort((a, b) => a.place - b.place)
    .map(rowName);
  return [...new Set(names)].slice(0, SPECIAL_COUNTS.teams);
}

const WORLD_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** An issue's `learners` value is a special edition. */
export function isSpecial(v: unknown): v is Special {
  return typeof v === 'object' && v !== null && (v as { kind?: unknown }).kind === 'special';
}

export interface SpecialContext {
  /** Published worlds; omitted, not checked. */
  worlds?: ReadonlySet<string> | undefined;
  pictures?: readonly Picture[] | undefined;
  /** The public leaderboard's rows for the event (TB-i2); omitted, not checked. */
  leaderboard?: readonly ResultRow[] | undefined;
}

/** Everything that blocks approving a special edition, in plain words. Empty means it may be. */
export function specialProblems(s: Special, ctx: SpecialContext = {}): string[] {
  const out: string[] = [];
  const L = SPECIAL_LIMITS;
  const text = (where: string, value: string, max: number, required = true) => {
    const v = value.trim();
    if (!v) {
      if (required) out.push(`${where}: empty`);
    } else if (length(v) > max) out.push(`${where}: ${length(v)} characters, at most ${max}`);
  };

  // Page 1 · Cover
  text('Event name', s.event.name, L.eventName);
  if (!DATE.test(s.event.date)) out.push('Event: the date');
  text('Cover line', s.cover.line, L.coverLine);
  text('Cover deck', s.cover.deck, L.deck);
  // Page 2 · The story
  text('Story headline', s.story.headline, L.headline);
  text('Story standfirst', s.story.standfirst, L.standfirst);
  text('Story', s.story.body, L.body);
  if (s.story.numbers.length !== SPECIAL_COUNTS.numbers) out.push('Big numbers: four');
  s.story.numbers.forEach((n, i) => {
    text(`Number ${i + 1}`, n.value, L.numberValue);
    text(`Number ${i + 1} words`, n.label, L.numberLabel);
  });
  text('Team quote', s.story.quote, L.quote, false);
  if (s.story.quote.trim()) text('Team quote by (nickname)', s.story.quoteBy, L.quoteBy);
  if (s.story.tips.length !== SPECIAL_COUNTS.tips) out.push("Judges' notes: three tips");
  s.story.tips.forEach((tip, i) => text(`Tip ${i + 1}`, tip, L.tip));
  // Page 3 · The run and results
  if (!WORLD_ID.test(s.event.world)) out.push('The run: choose the world');
  else if (ctx.worlds && !ctx.worlds.has(s.event.world))
    out.push(`The run: the world "${s.event.world}" isn't published`);
  if (s.run.missions.length === 0) out.push('The run: at least one mission');
  if (s.run.missions.length > SPECIAL_COUNTS.missions)
    out.push(`The run: ${s.run.missions.length} missions, at most ${SPECIAL_COUNTS.missions}`);
  s.run.missions.forEach((m, i) => text(`Mission ${i + 1}`, m, L.mission));
  text('Scoring rule', s.run.scoring, L.scoring);
  if (s.run.trail.length > SPECIAL_COUNTS.trail) out.push('The run: the trail has too many points');
  if (s.run.trail.length > 0) {
    const size = s.run.size;
    if (!size || !(size.w > 0 && size.h > 0)) out.push("The run: the world's size");
    else if (s.run.trail.some((p) => !(p.x >= 0 && p.x <= size.w && p.y >= 0 && p.y <= size.h)))
      out.push('The run: the trail leaves the world');
  }
  const rows = s.run.results;
  if (rows.length === 0) out.push('Results: none yet');
  if (rows.length > SPECIAL_COUNTS.results)
    out.push(`Results: ${rows.length} rows, at most ${SPECIAL_COUNTS.results}`);
  rows.forEach((r, i) => {
    if (r.rank < (rows[i - 1]?.rank ?? 1) || !Number.isInteger(r.rank) || r.rank < 1)
      out.push(`Result ${i + 1}: the places are out of order`);
    text(`Result ${i + 1} team`, r.team, L.team);
    text(`Result ${i + 1} school or club`, r.where, L.where);
    text(`Result ${i + 1} time`, r.time, L.time, false);
    text(`Result ${i + 1} points`, r.points, L.points, false);
  });
  if (rows[0] && rows[0].rank !== 1) out.push('Results: the first row is the winner');
  if (ctx.leaderboard) {
    const key = (r: ResultRow) => [r.rank, r.team, r.where, r.time, r.points].join('|');
    const want = ctx.leaderboard.slice(0, rows.length).map(key).join('\n');
    if (rows.map(key).join('\n') !== want)
      out.push("Results: they don't match the public leaderboard");
  }
  // Page 4 · Back
  if (s.back.record !== null) text('Record to beat', s.back.record, L.record);
  if (s.back.teams.length === 0) out.push('Well done, every team: no teams');
  if (s.back.teams.length > SPECIAL_COUNTS.teams)
    out.push(`Well done, every team: ${s.back.teams.length}, at most ${SPECIAL_COUNTS.teams}`);
  s.back.teams.forEach((x, i) => text(`Team ${i + 1}`, x, L.team));
  text('Next challenge headline', s.back.next.headline, L.nextHeadline);
  text('Next challenge deck', s.back.next.deck, L.deck);
  const link = s.back.next.link;
  if (link) {
    text('Next challenge link words', link.label, L.linkLabel);
    if (!linkOk(link.href))
      out.push("Next challenge: only a page of our app (an outside link isn't allowed)");
  }

  // Pictures: only the cover (it may be the month's).
  const pictures = ctx.pictures;
  if (pictures) {
    if (!pictures.some((p) => p.slot === 'cover'))
      out.push('Picture: the cover picture is missing');
    for (const p of pictures) {
      if (p.face) out.push(`Picture (${p.slot}): marked as showing a face`);
      if (p.bytes > MAX_PICTURE_BYTES) out.push(`Picture (${p.slot}): over 600 KB`);
      if (!p.alt.trim()) out.push(`Picture (${p.slot}): describe it for screen readers`);
    }
    const total = pictures.reduce((n, p) => n + p.bytes, 0) + JSON.stringify(s).length;
    if (total > MAX_ISSUE_BYTES) out.push('The issue is over 1.5 MB');
  }
  return out;
}

/** An empty special edition: the editor's starting point (it doesn't pass the checks). */
export function blankSpecial(): Special {
  return {
    kind: 'special',
    event: { name: '', date: '', world: '', competition: null, bracket: null },
    cover: { line: '', deck: '' },
    story: {
      headline: '',
      standfirst: '',
      body: '',
      numbers: [],
      quote: '',
      quoteBy: '',
      tips: []
    },
    run: { missions: [], scoring: '', size: null, trail: [], results: [] },
    back: { record: null, teams: [], next: { headline: '', deck: '', link: null } }
  };
}
