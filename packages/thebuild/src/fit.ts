// Longer languages (docs/specs/the-build.md TB-20, hand-off v1.6 §3e). Every slot's guide limit in
// another language is the English one + 30%. A page whose words run more than 15% over what it
// holds in English drops whole optional items in a set order, proposed here and confirmed by a
// person in the editor; text is never cut and type never shrinks. A word wider than its column is
// flagged (a soft hyphen fixes it, or a shorter line).
import { COUNTS, length, LIMITS, type Learners, STRETCH } from './issue';

export { STRETCH };

/** From 15% over, the editor proposes the page's drops. */
export const PROPOSE_FROM = 1.15;

export const DROPS = [
  'news4',
  'did3',
  'names',
  'byline',
  'robotStandfirst',
  'recordJoin',
  'coming3'
] as const;
export type Drop = (typeof DROPS)[number];

/** Each page's drops, in the order they are proposed (hand-off §3e.3). */
export const DROP_ORDER: Readonly<Record<number, readonly Drop[]>> = {
  2: ['news4'],
  3: ['did3', 'names'],
  4: ['byline'],
  6: ['robotStandfirst'],
  7: ['recordJoin', 'coming3']
};

/** What each drop does, for the editor. */
export const DROP_NAMES: Record<Drop, string> = {
  news4: 'Leave out the 4th news item',
  did3: 'Leave out the 3rd story',
  names: 'The names note on one line',
  byline: 'Leave out the byline',
  robotStandfirst: 'Leave out the standfirst',
  recordJoin: 'Each record joins its level line',
  coming3: 'Coming up shows 3 dates'
};

/** A slot's limit in a language. */
export const guideLimit = (max: number, lang: string) =>
  lang === 'en' ? max : Math.floor(max * STRETCH);

/** The drops an issue carries, ignoring anything unknown. */
export const dropsOf = (l: Learners): Drop[] =>
  (l.drops ?? []).filter((d): d is Drop => (DROPS as readonly string[]).includes(d));

const chars = (...xs: (string | null | undefined)[]) =>
  xs.reduce((n, x) => n + length((x ?? '').trim()), 0);

/** One line of a page's text, in characters, for drops that save a line rather than an item. */
const LINE = 60;
/** One line of a mission card. */
const CARD_LINE = 25;

const news = (n: Learners['news'][number] | undefined) =>
  n ? chars(n.place, n.headline, n.body, n.source) : 0;
const did = (d: Learners['did']['items'][number] | undefined) =>
  d ? chars(d.kicker, d.headline, d.body, d.source) : 0;

/** What each page holds in English with every slot full: its words' room, in characters. */
const ROOM: Readonly<Record<number, number>> = {
  2:
    LIMITS.note +
    COUNTS.news * (LIMITS.kicker + LIMITS.newsHeadline + LIMITS.newsBody + LIMITS.source),
  3:
    LIMITS.pageHeadline +
    LIMITS.standfirst +
    COUNTS.did * (LIMITS.kicker + LIMITS.didHeadline + LIMITS.didBody + LIMITS.source) +
    LIMITS.makerName +
    LIMITS.makerJob +
    LIMITS.makerQuote,
  4: LIMITS.storyHeadline + LIMITS.standfirst + LIMITS.byline + LIMITS.storyBody,
  6:
    LIMITS.pageHeadline +
    LIMITS.standfirst +
    COUNTS.labels * LIMITS.robotLabel +
    3 * (LIMITS.articleHeadline + LIMITS.articleBody + LIMITS.fact),
  7:
    COUNTS.missions * (LIMITS.missionTitle + LIMITS.missionStory + LIMITS.record) +
    LIMITS.winnersTitle +
    COUNTS.places * (LIMITS.team + LIMITS.result) +
    COUNTS.coming * LIMITS.comingWhat
};

/** The words on a page, in characters. */
function words(l: Learners, page: number): number {
  switch (page) {
    case 2:
      return chars(l.note) + l.news.reduce((n, x) => n + news(x), 0);
    case 3:
      return (
        chars(l.did.headline, l.did.standfirst) +
        l.did.items.reduce((n, x) => n + did(x), 0) +
        (l.maker ? chars(l.maker.name, l.maker.job, l.maker.quote) : 0)
      );
    case 4:
      return chars(l.story.headline, l.story.standfirst, l.story.byline, l.story.body);
    case 6:
      return (
        chars(l.robot.headline, l.robot.standfirst, ...l.robot.labels) +
        l.robot.articles.reduce((n, a) => n + chars(a.headline, a.body, a.fact), 0)
      );
    case 7:
      return (
        l.missions.reduce((n, m) => n + chars(m.title, m.story, m.record), 0) +
        (l.winners
          ? chars(l.winners.title, ...l.winners.places.flatMap((p) => [p.team, p.result]))
          : 0) +
        l.coming.reduce((n, c) => n + chars(c.what), 0)
      );
    default:
      return 0;
  }
}

/** The room a drop makes on its page, in characters; 0 when it would change nothing. */
function saves(l: Learners, drop: Drop): number {
  switch (drop) {
    case 'news4':
      return l.news.filter((n) => n.headline.trim()).length >= COUNTS.news
        ? news(l.news.filter((n) => n.headline.trim())[COUNTS.news - 1])
        : 0;
    case 'did3':
      return l.did.items.length >= COUNTS.did ? did(l.did.items[COUNTS.did - 1]) : 0;
    case 'names':
      return l.did.items.length ? LINE : 0;
    case 'byline':
      return l.story.byline.trim() ? LINE : 0;
    case 'robotStandfirst':
      return chars(l.robot.standfirst);
    case 'recordJoin':
      return l.missions.filter((m) => m.record).length * CARD_LINE;
    case 'coming3': {
      if (l.coming.length < COUNTS.coming) return 0;
      const last = [...l.coming].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
      return chars(last?.what);
    }
  }
}

export interface PageFit {
  page: number;
  /** The page's words over what it holds in English, after the confirmed drops: 1.2 is 20% more. */
  stretch: number;
  /** Drops to confirm, in order, to bring the page to 15% over or less. */
  proposed: Drop[];
}

/**
 * How each page with a drop order fits, by characters: the editor's estimate. The pages
 * themselves are checked by rendering on the drafts site (TB-j2).
 */
export function pageFits(l: Learners): PageFit[] {
  const confirmed = new Set(dropsOf(l));
  return Object.entries(DROP_ORDER).map(([p, order]) => {
    const page = Number(p);
    const room = ROOM[page] ?? 1;
    let text = words(l, page);
    for (const d of order) if (confirmed.has(d)) text -= saves(l, d);
    const stretch = Math.round((text / room) * 100) / 100;
    const proposed: Drop[] = [];
    for (const d of order) {
      if (text / room <= PROPOSE_FROM) break;
      if (confirmed.has(d)) continue;
      const s = saves(l, d);
      if (s === 0) continue;
      proposed.push(d);
      text -= s;
    }
    return { page, stretch, proposed };
  });
}

/** How many characters fit across a column, by where the slot sits. */
function column(path: string): number {
  if (/^(news|missions|robot\.articles)\./.test(path)) return 20;
  if (/^(coming|winners|robot\.labels)\./.test(path)) return 22;
  return 30;
}

/** Words wider than their column: the slot and the word. A soft hyphen (U+00AD) splits a word. */
export function longWords(l: Learners): { slot: string; word: string }[] {
  const out: { slot: string; word: string }[] = [];
  const walk = (v: unknown, path: string) => {
    if (typeof v === 'string') {
      if (/(^|\.)(href|world|date|level|code)$/.test(path)) return;
      for (const w of v.split(/[\s\u00ad/-]+/))
        if (length(w.replace(/[.,;:!?"“”‘’()]/g, '')) > column(path))
          out.push({ slot: path, word: w });
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}.${i}`));
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
  };
  walk({ ...l, drops: undefined }, '');
  return out;
}

/** What blocks approval in a language other than English (TB-20); none for English. */
export function fitProblems(l: Learners, lang: string): string[] {
  if (lang === 'en') return [];
  const out: string[] = [];
  for (const f of pageFits(l)) {
    const over = Math.round((f.stretch - 1) * 100);
    if (f.proposed.length)
      out.push(
        `Page ${f.page}: the words run ${over}% over the English page; confirm: ${f.proposed
          .map((d) => DROP_NAMES[d].toLowerCase())
          .join(', then ')}`
      );
    else if (f.stretch > STRETCH)
      out.push(`Page ${f.page}: the words run ${over}% over the English page; shorten them`);
  }
  for (const w of longWords(l))
    out.push(`A word wider than its column (${w.slot}): "${w.word}"; add a soft hyphen or reword`);
  return out;
}
