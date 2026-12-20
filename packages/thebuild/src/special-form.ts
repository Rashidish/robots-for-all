// The special edition's editor in the back office (docs/specs/the-build.md TB-21): the slots
// marketing writes, page by page with their limits, and "Draft from the competition", which fills
// the event, the results table, every team and the record to beat from the competition's public
// leaderboard. Those automatic parts aren't typed: they ride in a hidden field and the approval
// check compares them with the leaderboard again (migration 0330), so an edit can't slip through.
import type { EditorPage, Field } from './form';
import {
  blankSpecial,
  type LeaderRow,
  resultsFrom,
  SPECIAL_COUNTS,
  SPECIAL_LIMITS as L,
  type Special,
  teamsFrom
} from './special';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** The parts of a special edition the competition fills, kept as they are between saves. */
export type SpecialAuto = Pick<Special['run'], 'results' | 'size' | 'trail'> & {
  competition: string | null;
  bracket: string | null;
  record: string | null;
  teams: string[];
};

export function autoOf(s: Special): SpecialAuto {
  return {
    competition: s.event.competition ?? null,
    bracket: s.event.bracket ?? null,
    results: s.run.results,
    size: s.run.size,
    trail: s.run.trail,
    record: s.back.record,
    teams: s.back.teams
  };
}

/** The form, page by page, filled from a special edition. */
export function specialEditorPages(s: Special): EditorPage[] {
  const f = (
    name: string,
    label: string,
    value: string | null | undefined,
    max: number,
    kind: Field['kind'] = 'text'
  ): Field => ({ name, label, value: value ?? '', max, kind });
  return [
    {
      title: 'Page 1 · Cover',
      fields: [
        f('event.name', 'Event name (on the gold band)', s.event.name, L.eventName),
        f('event.date', 'Day of the event', s.event.date, 10, 'date'),
        f('cover.line', 'Cover line', s.cover.line, L.coverLine),
        f('cover.deck', 'Cover deck', s.cover.deck, L.deck, 'area')
      ]
    },
    {
      title: 'Page 2 · The story',
      fields: [
        f('story.headline', 'Headline', s.story.headline, L.headline),
        f('story.standfirst', 'Standfirst', s.story.standfirst, L.standfirst, 'area'),
        f('story.body', 'Story (a blank line between paragraphs)', s.story.body, L.body, 'area'),
        ...range(SPECIAL_COUNTS.numbers).flatMap((i) => [
          f(`number.${i}.value`, `Big number ${i + 1}`, s.story.numbers[i]?.value, L.numberValue),
          f(
            `number.${i}.label`,
            `Big number ${i + 1} words`,
            s.story.numbers[i]?.label,
            L.numberLabel
          )
        ]),
        f('story.quote', 'Team quote (optional)', s.story.quote, L.quote, 'area'),
        f('story.quoteBy', 'Quote by (the team’s nickname)', s.story.quoteBy, L.quoteBy),
        ...range(SPECIAL_COUNTS.tips).map((i) =>
          f(`tip.${i}`, `Judges’ tip ${i + 1}`, s.story.tips[i], L.tip, 'area')
        )
      ]
    },
    {
      title: 'Page 3 · The run and results',
      fields: [
        f('event.world', 'World', s.event.world, 40, 'world'),
        ...range(SPECIAL_COUNTS.missions).map((i) =>
          f(`mission.${i}`, `Mission ${i + 1}`, s.run.missions[i], L.mission)
        ),
        f('run.scoring', 'Scoring rule (one line)', s.run.scoring, L.scoring)
      ]
    },
    {
      title: 'Page 4 · Back page',
      fields: [
        f('next.headline', 'Next challenge headline', s.back.next.headline, L.nextHeadline),
        f('next.deck', 'Next challenge deck', s.back.next.deck, L.deck, 'area'),
        f(
          'next.link.label',
          'Next challenge link words (optional)',
          s.back.next.link?.label,
          L.linkLabel
        ),
        f(
          'next.link.href',
          'Next challenge link: a page of our app, e.g. /competitions/',
          s.back.next.link?.href,
          200
        )
      ]
    }
  ];
}

const parseAuto = (raw: string | null): SpecialAuto => {
  const none = autoOf(blankSpecial());
  try {
    const a = JSON.parse(raw ?? '') as Partial<SpecialAuto> | null;
    if (!a || typeof a !== 'object') return none;
    return {
      competition: typeof a.competition === 'string' ? a.competition : null,
      bracket: typeof a.bracket === 'string' ? a.bracket : null,
      results: Array.isArray(a.results) ? a.results.slice(0, SPECIAL_COUNTS.results) : [],
      size: a.size && typeof a.size.w === 'number' && typeof a.size.h === 'number' ? a.size : null,
      trail: Array.isArray(a.trail) ? a.trail.slice(0, SPECIAL_COUNTS.trail) : [],
      record: typeof a.record === 'string' ? a.record : null,
      teams: Array.isArray(a.teams)
        ? a.teams.filter((x): x is string => typeof x === 'string').slice(0, SPECIAL_COUNTS.teams)
        : []
    };
  } catch {
    return none;
  }
};

/** A special edition from the posted form (`auto` is the hidden field's JSON). */
export function readSpecialForm(get: (name: string) => string | null): Special {
  const v = (n: string) => (get(n) ?? '').replace(/\r\n/g, '\n').trim();
  const auto = parseAuto(get('auto'));
  const link = { label: v('next.link.label'), href: v('next.link.href') };
  return {
    kind: 'special',
    event: {
      name: v('event.name'),
      date: v('event.date'),
      world: v('event.world'),
      competition: auto.competition,
      bracket: auto.bracket
    },
    cover: { line: v('cover.line'), deck: v('cover.deck') },
    story: {
      headline: v('story.headline'),
      standfirst: v('story.standfirst'),
      body: v('story.body'),
      numbers: range(SPECIAL_COUNTS.numbers).map((i) => ({
        value: v(`number.${i}.value`),
        label: v(`number.${i}.label`)
      })),
      quote: v('story.quote'),
      quoteBy: v('story.quoteBy'),
      tips: range(SPECIAL_COUNTS.tips).map((i) => v(`tip.${i}`))
    },
    run: {
      missions: range(SPECIAL_COUNTS.missions)
        .map((i) => v(`mission.${i}`))
        .filter(Boolean),
      scoring: v('run.scoring'),
      size: auto.size,
      trail: auto.trail,
      results: auto.results
    },
    back: {
      record: auto.record,
      teams: auto.teams,
      next: {
        headline: v('next.headline'),
        deck: v('next.deck'),
        link: link.label || link.href ? link : null
      }
    }
  };
}

/** What the database gives for a competition's special edition (newsletter_special_facts). */
export interface SpecialFacts {
  id: string;
  name: string;
  /** YYYY-MM-DD: the day it closed (the event day for an event). */
  date: string;
  world: string | null;
  brackets: string[];
  rows: LeaderRow[];
}

const clip = (s: string, max: number) =>
  [...s].length > max ? [...s].slice(0, max - 1).join('') + '…' : s;

/**
 * Draft from the competition: the event's name, day and world (when not typed yet), the results
 * table and every team from the chosen bracket (the first with results when none is chosen), and
 * the record to beat (the winner's). Marketing's words stay as typed.
 */
export function draftSpecial(s: Special, facts: SpecialFacts, bracket?: string | null): Special {
  // The competition's brackets first, then any the rows are in (adults are placed apart).
  const withRows = [...new Set([...facts.brackets, ...facts.rows.map((r) => r.bracket)])].filter(
    (b) => facts.rows.some((r) => r.bracket === b)
  );
  const b = bracket && withRows.includes(bracket) ? bracket : (withRows[0] ?? null);
  const results = b ? resultsFrom(facts.rows, b) : [];
  const win = results[0];
  const record = win ? clip(`${win.team} · ${win.time || `${win.points} points`}`, L.record) : null;
  return {
    ...s,
    event: {
      ...s.event,
      name: s.event.name || clip(facts.name, L.eventName),
      date: s.event.date || facts.date,
      world: s.event.world || facts.world || '',
      competition: facts.id,
      bracket: b
    },
    run: { ...s.run, results },
    back: { ...s.back, record, teams: b ? teamsFrom(facts.rows, b) : [] }
  };
}
