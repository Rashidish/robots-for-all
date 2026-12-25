// The dry run (event builder spec EV-4): plays a whole event from a template with made-up teams,
// random scores and absences, and shows the schedule, ranking, knockout, awards, certificates and
// exports, with every rule it couldn't apply. A template can't be sent for review until a dry run
// has no problems. Pure and seeded: the same template and seed always give the same event.
import { BRACKETS, findBlock, rubricPercent, type TIEBREAKS } from './blocks';
import { type CategorySettings, categoryOf, yearsOf } from './registration';
import {
  emptyHistory,
  type BoardSettings,
  pairRound,
  playKnockout,
  practiceSlots,
  type PracticeSettings,
  type QualifyingSettings,
  rankQualifying,
  seedOrder
} from './eventday';
import { random } from './random';
import {
  medalBandFor,
  clock,
  drawField,
  type FieldDrawSettings,
  scoreSheet,
  sheetFor,
  type SheetSettings,
  sheetProblems
} from './scoring';
import { checkTemplate, settingsOf, Template } from './template';

export interface DryTeam {
  id: string;
  name: string;
  bracket: string;
  members: number;
  /** Members' birth years, when the template has categories (EV-11). */
  birthYears: number[];
  /** Every member's consents recorded (EV-12); a team without them can't start. */
  consented: boolean;
  absent: boolean;
  /** "passed", "fixed" (passed after a fix), "failed", or null (no inspection, or absent). */
  inspection: 'passed' | 'fixed' | 'failed' | null;
}

export interface DryRow {
  team: string;
  bracket: string;
  place: number;
  /** What the ranking compares, in words: "12.4 s (1 penalty)", "17/20", "1 250 points". */
  score: string;
  flagged?: boolean;
}

export interface DryMatch {
  stage: string;
  a: string | null;
  b: string | null;
  score: string;
  winner: string | null;
}

export interface DryRun {
  teams: DryTeam[];
  schedule: string[];
  ranking: DryRow[];
  matches: DryMatch[];
  awards: { kind: string; team: string }[];
  certificates: number;
  exports: {
    team_list: string;
    results: string;
    winners: string;
    /** The post-event report's headings, filled (EV-27); empty without the exports block. */
    report: { heading: string; value: string }[];
  };
  /** Rules the dry run couldn't apply; empty means the template passed. */
  problems: string[];
}

export { random } from './random';

const ANIMALS = ['Rhinos', 'Eagles', 'Lions', 'Geckos', 'Owls', 'Zebras', 'Meerkats', 'Kudus'];
const COLOURS = ['Red', 'Blue', 'Green', 'Gold', 'Silver', 'Orange'];

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n');

/** Places within a bracket from a sorted list, ties sharing a place. */
function place<T>(sorted: T[], same: (a: T, b: T) => boolean): number[] {
  const out: number[] = [];
  sorted.forEach((x, i) => {
    const prev = sorted[i - 1];
    out.push(i > 0 && prev !== undefined && same(prev, x) ? (out[i - 1] ?? i + 1) : i + 1);
  });
  return out;
}

export { seedOrder };

/** Round robin pairs by the circle method (null is a bye). */
export function roundRobin<T>(teams: T[]): [T, T][][] {
  const list: (T | null)[] = [...teams];
  if (list.length % 2 === 1) list.push(null);
  const rounds: [T, T][][] = [];
  for (let r = 0; r < list.length - 1; r++) {
    const round: [T, T][] = [];
    for (let i = 0; i < list.length / 2; i++) {
      const a = list[i];
      const b = list[list.length - 1 - i];
      if (a != null && b != null) round.push([a, b]);
    }
    rounds.push(round);
    list.splice(1, 0, list.pop() as T | null);
  }
  return rounds;
}

interface Stats {
  team: string;
  points: number;
  scored: number;
  against: number;
  penalties: number;
}

function playMatches(
  present: DryTeam[],
  s: {
    groups: number;
    advance: number;
    third_place: boolean;
    tiebreak: (typeof TIEBREAKS)[number][];
    win_points: number;
    draw_points: number;
  },
  rnd: () => number,
  out: DryRun,
  bracket: string
): DryRow[] {
  const score = () => Math.floor(rnd() * 5);
  const pen = () => (rnd() < 0.2 ? 1 : 0);
  const name = (id: string) => out.teams.find((t) => t.id === id)?.name ?? id;
  let seeded: string[] = present.map((t) => t.id);
  const tables: DryRow[] = [];

  if (s.groups > 0) {
    if (present.length < 2 * s.groups) {
      out.problems.push(
        `match_play (${bracket}): ${present.length} teams can't fill ${s.groups} groups of at least 2`
      );
      return [];
    }
    const groups: DryTeam[][] = Array.from({ length: s.groups }, () => []);
    // Snake order, as the database draws them.
    present.forEach((t, i) => {
      const lap = Math.floor(i / s.groups);
      const g = lap % 2 === 0 ? i % s.groups : s.groups - 1 - (i % s.groups);
      groups[g]?.push(t);
    });
    const smallest = Math.min(...groups.map((g) => g.length));
    if (s.advance > smallest)
      out.problems.push(
        `match_play (${bracket}): ${s.advance} go through from a group of only ${smallest}`
      );
    const through: string[][] = [];
    groups.forEach((g, gi) => {
      const stats = new Map<string, Stats>(
        g.map((t) => [t.id, { team: t.id, points: 0, scored: 0, against: 0, penalties: 0 }])
      );
      for (const round of roundRobin(g))
        for (const [a, b] of round) {
          const [x, y, px, py] = [score(), score(), pen(), pen()];
          const sa = stats.get(a.id) as Stats;
          const sb = stats.get(b.id) as Stats;
          sa.scored += x;
          sa.against += y;
          sa.penalties += px;
          sb.scored += y;
          sb.against += x;
          sb.penalties += py;
          if (x > y) sa.points += s.win_points;
          else if (y > x) sb.points += s.win_points;
          else {
            sa.points += s.draw_points;
            sb.points += s.draw_points;
          }
          out.matches.push({
            stage: `Group ${gi + 1}`,
            a: a.name,
            b: b.name,
            score: `${x}–${y}`,
            winner: x > y ? a.name : y > x ? b.name : null
          });
        }
      const key = (st: Stats, k: (typeof TIEBREAKS)[number]) =>
        k === 'points'
          ? st.points
          : k === 'difference'
            ? st.scored - st.against
            : k === 'scored'
              ? st.scored
              : -st.penalties;
      // The drawn lot is the last tie-breaker: the team's place in the (random) list.
      const table = [...stats.values()].sort((a, b) => {
        for (const k of s.tiebreak) {
          const d = key(b, k) - key(a, k);
          if (d !== 0) return d;
        }
        return seeded.indexOf(a.team) - seeded.indexOf(b.team);
      });
      table.forEach((st, i) =>
        tables.push({
          team: name(st.team),
          bracket,
          place: i + 1,
          score: `Group ${gi + 1}: ${st.points} pts, ${st.scored}–${st.against}`
        })
      );
      through.push(table.slice(0, s.advance).map((st) => st.team));
    });
    // Group winners first, then runners-up, and so on.
    seeded = [];
    for (let r = 0; r < s.advance; r++)
      for (const g of through) {
        const team = g[r];
        if (team) seeded.push(team);
      }
  }

  if (seeded.length < 2) {
    out.problems.push(`match_play (${bracket}): fewer than 2 teams for a knockout`);
    return tables;
  }
  let size = 1;
  while (size < seeded.length) size *= 2;
  let round: (string | null)[] = seedOrder(size).map((n) => seeded[n - 1] ?? null);
  const losers: string[] = [];
  const stageName = (n: number) =>
    n === 2 ? 'Final' : n === 4 ? 'Semi-final' : n === 8 ? 'Quarter-final' : `Round of ${n}`;
  let semiLosers: string[] = [];
  while (round.length > 1) {
    const next: (string | null)[] = [];
    const stage = stageName(round.length);
    const lost: string[] = [];
    for (let i = 0; i < round.length; i += 2) {
      const a = round[i] ?? null;
      const b = round[i + 1] ?? null;
      if (a === null || b === null) {
        next.push(a ?? b);
        if (a ?? b)
          out.matches.push({
            stage,
            a: name((a ?? b) as string),
            b: null,
            score: 'bye',
            winner: name((a ?? b) as string)
          });
        continue;
      }
      // Knockouts can't end level: replay until someone wins.
      let [x, y] = [score(), score()];
      while (x === y) [x, y] = [score(), score()];
      const w = x > y ? a : b;
      lost.push(w === a ? b : a);
      next.push(w);
      out.matches.push({ stage, a: name(a), b: name(b), score: `${x}–${y}`, winner: name(w) });
    }
    if (round.length === 4) semiLosers = lost;
    losers.unshift(...lost);
    round = next;
  }
  const champion = round[0] as string;
  const order = [champion, ...losers];
  if (s.third_place && semiLosers.length === 2) {
    const [a, b] = semiLosers as [string, string];
    let [x, y] = [score(), score()];
    while (x === y) [x, y] = [score(), score()];
    const w = x > y ? a : b;
    out.matches.push({
      stage: 'Third place',
      a: name(a),
      b: name(b),
      score: `${x}–${y}`,
      winner: name(w)
    });
    // Third place before fourth.
    const i = order.indexOf(w);
    const j = order.indexOf(w === a ? b : a);
    if (i > j) [order[i], order[j]] = [order[j] as string, order[i] as string];
  }
  // The knockout decides the top places; everyone else follows in their group table order.
  const top = order.map((t, i) => ({ team: name(t), bracket, place: i + 1, score: 'knockout' }));
  const rest = tables
    .filter((r) => !top.some((x) => x.team === r.team))
    .sort((a, b) => a.place - b.place)
    .map((r, i) => ({ ...r, place: top.length + i + 1 }));
  return [...top, ...rest];
}

/**
 * Plays an event from the template. `teams` made-up teams (24 by default), about one in ten absent,
 * one in twenty failing inspection.
 */
export function dryRun(
  raw: unknown,
  opts: { seed?: number; teams?: number; year?: number } = {}
): DryRun {
  const out: DryRun = {
    teams: [],
    schedule: [],
    ranking: [],
    matches: [],
    awards: [],
    certificates: 0,
    exports: { team_list: '', results: '', winners: '', report: [] },
    problems: []
  };
  const found = checkTemplate(raw);
  if (found.length > 0) {
    out.problems.push(...found);
    return out;
  }
  const t = Template.parse(raw);
  const rnd = random(opts.seed ?? 1);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
  const has = (b: string) => t.blocks.some((x) => x.block === b);

  for (const b of t.blocks)
    if (!KNOWN.has(b.block)) out.problems.push(`${b.block}: the dry run can't play this block yet`);

  // Registration: brackets (version 1), or categories by birth year or age (EV-11), else one.
  const reg = settingsOf<{ team_min: number; team_max: number; brackets?: string[] }>(
    t,
    'registration'
  ) ?? { team_min: 1, team_max: 1, brackets: [BRACKETS[1]] };
  const cats = settingsOf<CategorySettings>(t, 'categories');
  const year = opts.year ?? 2027;
  const brackets = reg.brackets ?? cats?.ranges.map((r) => r.id) ?? ['open'];
  const consent = settingsOf<{ kinds: string[] }>(t, 'consents');
  const n = opts.teams ?? 24;
  for (let i = 0; i < n; i++) {
    const bracket = brackets[i % brackets.length] as string;
    const members = reg.team_min + Math.floor(rnd() * (reg.team_max - reg.team_min + 1));
    const range = cats?.ranges.find((r) => r.id === bracket);
    const years = range && cats ? yearsOf(range, cats.by, year) : [];
    const birthYears = years.length ? Array.from({ length: members }, () => pick(years)) : [];
    if (cats && categoryOf(birthYears, cats, year) !== bracket)
      out.problems.push(`categories: team ${i + 1} doesn't fall in ${bracket}`);
    out.teams.push({
      id: `t${i + 1}`,
      name: `${pick(COLOURS)} ${pick(ANIMALS)} ${i + 1}`,
      bracket,
      members,
      birthYears,
      // About one team in twenty has a member whose consent is still missing (EV-12).
      consented: consent ? rnd() >= 0.05 : true,
      absent: false,
      inspection: null
    });
  }
  out.schedule.push(
    `Registration: ${n} teams in ${brackets.join(', ')}${cats ? ` (by ${cats.by.replace('_', ' ')}, oldest member)` : ''}`
  );
  if (consent)
    out.schedule.push(
      `Consents (${consent.kinds.join(', ')}): ${out.teams.filter((x) => !x.consented).length} teams can't start yet`
    );

  // Check-in and inspection.
  if (has('check_in')) {
    for (const team of out.teams) team.absent = rnd() < 0.1;
    out.schedule.push(
      `Check-in: ${out.teams.filter((x) => !x.absent).length} arrived, ${out.teams.filter((x) => x.absent).length} absent`
    );
  }
  const items = settingsOf<{ items: string[] }>(t, 'inspection')?.items;
  if (items) {
    for (const team of out.teams.filter((x) => !x.absent)) {
      const r = rnd();
      team.inspection = r < 0.05 ? 'failed' : r < 0.2 ? 'fixed' : 'passed';
    }
    const failed = out.teams.filter((x) => x.inspection === 'failed').length;
    out.schedule.push(`Inspection (${items.length} items): ${failed} failed`);
  }
  const plays = (x: DryTeam) => x.consented && !x.absent && x.inspection !== 'failed';

  // Badges, practice and boards (EV-13, EV-15, EV-16).
  const badges = settingsOf<{ roles: string[]; per_page: number }>(t, 'accreditation');
  if (badges) {
    const here = out.teams.filter((x) => !x.absent);
    const count = (role: string) =>
      role === 'participant'
        ? here.reduce((s, x) => s + x.members, 0)
        : role === 'coach'
          ? here.length
          : 4;
    const total = badges.roles.reduce((s, r) => s + count(r), 0);
    out.schedule.push(
      `Badges: ${badges.roles.map((r) => `${count(r)} ${r}`).join(', ')}; ${Math.ceil(total / badges.per_page)} pages`
    );
  }
  const practising = settingsOf<PracticeSettings>(t, 'practice');
  if (practising) {
    const slots = practiceSlots(
      out.teams.filter(plays).map((x) => x.name),
      new Set(),
      practising
    );
    const ends = Math.max(0, ...slots.map((x) => x.start)) + practising.slot_minutes;
    out.schedule.push(
      `Practice: ${slots.length} slots of ${practising.slot_minutes} min on ${practising.boards} boards, ${ends} min in all`
    );
  }
  const board = settingsOf<BoardSettings>(t, 'boards');
  const qual = settingsOf<QualifyingSettings>(t, 'qualifying');
  const knockout = settingsOf<{ advance: number; third_place: boolean }>(t, 'knockout_score');

  // Round timer and field set-up draw (EV-17, EV-23).
  const timer = settingsOf<{ seconds: number; direction: string; reset: string }>(t, 'round_timer');
  if (timer)
    out.schedule.push(
      `Round timer: ${clock(timer.seconds)} counting ${timer.direction}; a reset ${timer.reset === 'restart' ? 'starts again' : 'keeps time and penalties'}`
    );
  const draw = settingsOf<FieldDrawSettings>(t, 'field_draw');
  if (draw)
    for (const round of draw.when === 'once' ? [1] : [1, 2]) {
      const d = drawField(draw, opts.seed ?? 1, round);
      const show = (xs: { piece: string; position: number }[]) =>
        xs.map((x) => `${x.piece}@${x.position}`).join(' ');
      out.schedule.push(
        `Field set-up${draw.categories?.length ? ` for ${draw.categories.join(', ')}` : ''}${draw.when === 'once' ? '' : ` round ${round}`}: ${show(d.a)}${draw.mirrored ? ' (both halves)' : `; other half ${show(d.b)}`}`
      );
    }
  const sheets = settingsOf<SheetSettings>(t, 'mission_sheet');
  if (sheets)
    out.problems.push(...sheetProblems(sheets, cats ? cats.ranges.map((r) => r.id) : null));

  // Scoring, within each bracket.
  for (const bracket of brackets) {
    const present = out.teams.filter((x) => x.bracket === bracket && plays(x));
    if (present.length === 0) {
      out.problems.push(`${bracket}: no team left to play`);
      continue;
    }
    const sim = settingsOf<{ max_attempts: number; world: string }>(t, 'simulator_entries');
    const timed = settingsOf<{ penalty_seconds: number; max_penalties: number }>(t, 'timed_run');
    const rubric = settingsOf<{ criteria: { id: string; max: number }[]; spread_flag: number }>(
      t,
      'rubric'
    );
    const match = settingsOf<Parameters<typeof playMatches>[1]>(t, 'match_play');
    // The project rubric (EV-88): each project scored by two judges on the weighted criteria,
    // its final mark their weighted average as a percentage, with its medal band (EV-87).
    const projects = settingsOf<{
      criteria: { name: string; max_points: number; weight: number }[];
    }>(t, 'project_rubric');
    const bands = settingsOf<{ bands: { kind: string; min: number }[] }>(t, 'medal_bands');
    const sheet = sheets ? sheetFor(sheets, bracket) : undefined;
    if (sheets && !sheet) continue;
    if (sheet) {
      // Qualifying rounds (two without the qualifying block); about one round in twenty missed.
      const rounds = qual?.rounds ?? 2;
      if (board) {
        const history = emptyHistory();
        for (let r = 1; r <= rounds; r++) {
          const heats = pairRound(
            present.map((x) => x.name),
            board,
            opts.seed ?? 1,
            r,
            history
          );
          const waves = Math.max(...heats.map((h) => h.wave));
          out.schedule.push(
            `${bracket} round ${r}: ${heats.length} heats on ${board.boards} boards in ${waves} wave${waves === 1 ? '' : 's'}${board.per_board === 2 ? ` (${heats.filter((h) => h.b === null).length} alone)` : ''}`
          );
        }
      }
      let penaltyCount = 0;
      const rows = present.map((x) => {
        const round = () => {
          const counts: Record<string, number> = {};
          for (const i of sheet.items) counts[i.id] = Math.floor(rnd() * ((i.max ?? 5) + 1));
          for (const p of sheet.penalties) {
            counts[p.id] = Math.min(p.max ?? 2, Math.floor(rnd() * 3));
            penaltyCount += counts[p.id] ?? 0;
          }
          const r = scoreSheet(sheet, counts);
          if (r.problems.length) out.problems.push(...r.problems.map((m) => `mission_sheet: ${m}`));
          return r.total;
        };
        penaltyCount = 0;
        const played = Array.from({ length: rounds }, () => (rnd() < 0.05 ? null : round()));
        return { team: x.name, rounds: played, penalties: penaltyCount };
      });
      const ranked = rankQualifying(
        rows,
        qual ?? { rounds, rank_by: 'best', best_n: 1, tiebreak: ['highest_round'] },
        opts.seed ?? 1
      );
      const shown = (r: (typeof rows)[number]) => r.rounds.map((x) => x ?? '–').join(', ');
      const qualifyingRows: DryRow[] = ranked.map((r) => {
        const row = rows.find((x) => x.team === r.team);
        return {
          team: r.team,
          bracket,
          place: r.place,
          score: `${r.value} points (rounds ${row ? shown(row) : ''})${r.decidedBy ? `, tie broken by ${r.decidedBy.replace('_', ' ')}` : ''}`
        };
      });
      out.schedule.push(
        `${bracket}: ${rows.length} teams, ${rounds} rounds on the mission sheet (${sheet.items.length} items, ${sheet.bonuses.length} bonuses, ${sheet.penalties.length} penalties)${qual ? `, ranked by ${qual.rank_by.replace('_', ' ')}` : ''}`
      );
      if (knockout && ranked.length < 4)
        out.problems.push(`knockout_score: ${bracket} has ${ranked.length} teams, fewer than 4`);
      if (knockout && ranked.length >= 4) {
        let size = 4;
        while (size * 2 <= Math.min(knockout.advance, ranked.length)) size *= 2;
        if (size < knockout.advance)
          out.schedule.push(`${bracket}: only ${size} advance (${ranked.length} teams)`);
        const play = (): [number, number] => {
          const one = () => {
            const counts: Record<string, number> = {};
            for (const i of sheet.items) counts[i.id] = Math.floor(rnd() * ((i.max ?? 5) + 1));
            return scoreSheet(sheet, counts).total;
          };
          return [one(), one()];
        };
        const k = playKnockout(
          ranked.map((r) => r.team),
          { advance: size, third_place: knockout.third_place },
          play
        );
        for (const h of k.heats)
          out.matches.push({
            stage: `${bracket} ${h.stage}`,
            a: h.a,
            b: h.b,
            score: `${h.scores[0]}–${h.scores[1]}${h.replay ? ` (replay ${h.replay[0]}–${h.replay[1]})` : ''}${h.by === 'rank' ? ' (better rank)' : ''}`,
            winner: h.winner
          });
        const top = new Set(k.places.map((p) => p.team));
        out.ranking.push(
          ...k.places.map((p) => ({ team: p.team, bracket, place: p.place, score: 'knockout' })),
          ...qualifyingRows
            .filter((r) => !top.has(r.team))
            .map((r, i) => ({ ...r, place: k.places.length + i + 1 }))
        );
      } else out.ranking.push(...qualifyingRows);
    } else if (sim) {
      const rows = present
        .map((x) => {
          const tries = 1 + Math.floor(rnd() * sim.max_attempts);
          let best = 0;
          for (let k = 0; k < tries; k++) best = Math.max(best, Math.floor(rnd() * 1000));
          return { team: x.name, best, tries };
        })
        .sort((a, b) => b.best - a.best);
      const places = place(rows, (a, b) => a.best === b.best);
      rows.forEach((r, i) =>
        out.ranking.push({
          team: r.team,
          bracket,
          place: places[i] as number,
          score: `${r.best} points (${r.tries} of ${sim.max_attempts} tries)`
        })
      );
      out.schedule.push(`${bracket}: ${rows.length} simulator entries (${sim.world}), each rerun`);
    } else if (timed) {
      const rows = present
        .map((x) => {
          const dnf = rnd() < 0.1;
          const penalties = Math.min(timed.max_penalties, Math.floor(rnd() * 4));
          const ms =
            Math.round((20 + rnd() * 60) * 1000) + penalties * timed.penalty_seconds * 1000;
          return { team: x.name, dnf, penalties, ms };
        })
        .sort((a, b) => Number(a.dnf) - Number(b.dnf) || a.ms - b.ms);
      const places = place(rows, (a, b) => a.dnf === b.dnf && a.ms === b.ms);
      rows.forEach((r, i) =>
        out.ranking.push({
          team: r.team,
          bracket,
          place: places[i] as number,
          score: r.dnf
            ? 'did not finish'
            : `${(r.ms / 1000).toFixed(1)} s (${r.penalties} penalt${r.penalties === 1 ? 'y' : 'ies'})`
        })
      );
      out.schedule.push(`${bracket}: ${rows.length} timed runs`);
    } else if (projects) {
      const criteria = projects.criteria.map((c, i) => ({ ...c, id: String(i) }));
      const judge = () =>
        Object.fromEntries(
          criteria.map((c) => [c.id, Math.floor(rnd() * (c.max_points + 1))] as const)
        );
      const rows = present
        .map((x) => ({ team: x.name, pct: rubricPercent(criteria, [judge(), judge()]) ?? 0 }))
        .sort((a, b) => b.pct - a.pct);
      const places = place(rows, (a, b) => a.pct === b.pct);
      rows.forEach((r, i) => {
        const band = bands ? medalBandFor(bands.bands, r.pct, 100) : null;
        out.ranking.push({
          team: r.team,
          bracket,
          place: places[i] as number,
          score: `${r.pct}%${band ? ` (${band})` : ''}`
        });
      });
      out.schedule.push(
        `${bracket}: ${rows.length} projects, two judges each on ${criteria.length} weighted criteria`
      );
    } else if (rubric) {
      const most = rubric.criteria.reduce((s, c) => s + c.max, 0);
      const rows = present
        .map((x) => {
          const judge = () =>
            rubric.criteria.reduce((s, c) => s + Math.floor(rnd() * (c.max + 1)), 0);
          const [a, b] = [judge(), judge()];
          return {
            team: x.name,
            total: (a + b) / 2,
            flagged: Math.abs(a - b) >= rubric.spread_flag
          };
        })
        .sort((a, b) => b.total - a.total);
      const places = place(rows, (a, b) => a.total === b.total);
      rows.forEach((r, i) =>
        out.ranking.push({
          team: r.team,
          bracket,
          place: places[i] as number,
          score: `${r.total}/${most}`,
          flagged: r.flagged
        })
      );
      out.schedule.push(
        `${bracket}: ${rows.length} showcases, two judges each; ${rows.filter((r) => r.flagged).length} flagged for the head judges`
      );
    } else if (match) {
      // A random draw, as the database's drawn lot.
      const drawn = [...present].sort(() => rnd() - 0.5);
      const rows = playMatches(drawn, match, rnd, out, bracket);
      out.ranking.push(...rows);
      out.schedule.push(
        `${bracket}: ${match.groups > 0 ? `${match.groups} groups, then ` : ''}a knockout`
      );
    }
  }

  // Awards and certificates.
  const awards = settingsOf<{ kinds: string[]; limit_per_team?: number }>(t, 'awards');
  if (awards) {
    const players = out.teams.filter(plays);
    // At most limit_per_team awards beyond placings for one team (EV-24; 0 or none: no limit).
    const limit = awards.limit_per_team ?? 0;
    const won = new Map<string, number>();
    for (const kind of awards.kinds) {
      const open = players.filter((p) => limit === 0 || (won.get(p.name) ?? 0) < limit);
      if (open.length === 0) {
        out.problems.push(`awards: no team may win ${kind} within the limit of ${limit} a team`);
        continue;
      }
      const team = pick(open).name;
      won.set(team, (won.get(team) ?? 0) + 1);
      out.awards.push({ kind, team });
    }
  }
  const cert = settingsOf<{ design?: string }>(t, 'certificates');
  if (cert?.design === 'off') out.schedule.push('Certificates: issued by the outside body');
  else if (has('certificates')) {
    const top = out.ranking.filter((r) => r.place <= 3).length;
    out.certificates = top + out.awards.length + out.teams.filter(plays).length;
    out.schedule.push(`Certificates: ${out.certificates}`);
  }

  out.exports.team_list = csv([
    ['team', 'bracket', 'members', 'consents', 'arrived', 'inspection'],
    ...out.teams.map((x) => [
      x.name,
      x.bracket,
      x.members,
      x.consented ? 'yes' : 'missing',
      x.absent ? 'no' : 'yes',
      x.inspection ?? ''
    ])
  ]);
  out.exports.results = csv([
    ['bracket', 'place', 'team', 'score'],
    ...out.ranking.map((r) => [r.bracket, r.place, r.team, r.score])
  ]);
  out.exports.winners = csv([
    ['bracket', 'place', 'award', 'team'],
    ...out.ranking.filter((r) => r.place <= 3).map((r) => [r.bracket, r.place, '', r.team]),
    ...out.awards.map((a) => ['', '', a.kind, a.team])
  ]);
  // The post-event report (EV-27): each heading filled from the event's own counts. People
  // counts below the minimum group size (10, as impact reporting) show as "fewer than 10".
  const exp = settingsOf<{ files: string[]; report: { heading: string; fill: string }[] }>(
    t,
    'exports'
  );
  if (exp) {
    const came = out.teams.filter((x) => !x.absent);
    const people = came.reduce((n, x) => n + x.members, 0);
    const counts: Record<string, number> = {
      teams: out.teams.length,
      participants: people,
      // The dry run has no genders: half and half, near enough, to show the rule.
      female: Math.floor(people / 2),
      male: Math.ceil(people / 2),
      categories: new Set(out.teams.map((x) => x.bracket)).size,
      schools: Math.ceil(out.teams.length / 3),
      teams_arrived: came.length,
      teams_passed_inspection: came.filter((x) => x.inspection !== 'failed').length,
      rounds_scored: out.ranking.length,
      judges: 0,
      winners: out.ranking.filter((r) => r.place <= 3).length + out.awards.length
    };
    const PEOPLE = new Set(['participants', 'female', 'male']);
    out.exports.report = exp.report.map((r) => {
      const n = counts[r.fill] ?? 0;
      return {
        heading: r.heading,
        value: PEOPLE.has(r.fill) && n < MIN_GROUP ? `fewer than ${MIN_GROUP}` : String(n)
      };
    });
    out.schedule.push(`Exports: ${exp.files.join(', ')}`);
  }
  return out;
}

/** The minimum group size for counts of people (impact reporting; report_settings.min_group). */
const MIN_GROUP = 10;

/** Blocks the dry run knows how to play. A new block joins here with its own play. */
const KNOWN = new Set([
  'registration',
  'simulator_entries',
  'check_in',
  'inspection',
  'timed_run',
  'rubric',
  'match_play',
  'awards',
  'certificates',
  'categories',
  'consents',
  'round_timer',
  'mission_sheet',
  'field_draw',
  'accreditation',
  'practice',
  'boards',
  'qualifying',
  'knockout_score',
  'branding',
  'exports',
  // The programme and the stream link don't change the day's runs or scores: nothing to play.
  'programme',
  'stream_link',
  // Stands are judged on their own pages, apart from the day's runs (EV-k3a).
  'exhibition',
  // Shifts are the staff's roster, apart from the day's runs (EV-k3b).
  'volunteer_shifts',
  // The survey comes after the event and changes nothing in it (EV-k3c).
  'feedback_survey',
  // The impact report reads the event's records after it and changes nothing (EV-k3d).
  'impact_report',
  // Hand-ins go through the submission kit, apart from the day's runs (EV-k3e).
  'hackathon',
  // Sales and gifts are paid through the shop service and change nothing in the event (EV-k3g).
  'merchandise',
  'donations',
  // Sponsor packages show sponsors and change nothing in the event (EV-k3h).
  'sponsor_packages',
  // Medal bands read the final marks after judging and change nothing in the day (EV-SF-a).
  'medal_bands',
  // The project rubric weighs the judges' marks after judging and changes nothing in the day (EV-SF-b1).
  'project_rubric',
  // The document checklist is ticked at project approval and changes nothing in the day (EV-SF-c1).
  'document_checklist',
  // Next-round invitations follow the published results and change nothing in the day (EV-SF-d1).
  'next_round',
  // The table plan places projects before the day; the day only shows it (EV-SF-e).
  'table_plan',
  // The judging-hall rule refuses some scans at the desk; scores and the order stay (EV-SF-f).
  'hall_rule',
  // Voice announcements read the queue aloud; the runs and scores stay (EV-VA-a).
  'voice_announcements'
]);

/** True when every block in the library can be played (the tests keep this so). */
export const playsEveryBlock = (ids: readonly string[]) =>
  ids.every((id) => KNOWN.has(id) && findBlock(id, 1) !== undefined);
