// The Build · for learners (docs/specs/the-build.md TB-1 to TB-7): one language of the learners'
// edition as fixed slots. The back office fills them; the page templates draw them; the database
// checks the same limits (migration 0326) whoever saves. No dependencies: the site, the back office
// and the tests share this file.

export const LEVELS = ['starter', 'pro', 'expert'] as const;
export type Level = (typeof LEVELS)[number];
/** The level names stay in English in every language, like badge names (owner, 2026-12-20). */
export const LEVEL_NAMES: Record<Level, string> = {
  starter: 'Starter',
  pro: 'Pro',
  expert: 'Expert'
};

/** A line to a page of our own app (never an outside link, TB-15): "/lessons/p1-crank-01/". */
export interface Link {
  label: string;
  href: string;
}

export interface NewsItem {
  place: string;
  headline: string;
  body: string;
  source: string;
}

export interface DidItem {
  kicker: string;
  headline: string;
  body: string;
  source: string;
  /** Learners named by id (TB-f: first names only with each parent's opt-in), else none. */
  learners: string[];
  /**
   * The first names opened for this reading only (TB-f2, from the certificate service); never
   * saved in the issue or kept on the device.
   */
  names?: string[];
}

export interface Mission {
  /** A published world in content/worlds. */
  world: string;
  level: Level;
  gears: 1 | 2 | 3;
  title: string;
  story: string;
  /** The record to beat, from the leaderboard ("Fastest stop: Sparks, 0:06.2"), or null. */
  record: string | null;
}

export interface Learners {
  cover: { line: string; deck: string };
  /** The "From Robots For All" note. */
  note: string;
  news: NewsItem[];
  did: { headline: string; standfirst: string; items: DidItem[] };
  maker: { name: string; job: string; quote: string } | null;
  story: {
    headline: string;
    standfirst: string;
    byline: string;
    body: string;
    steps: { title: string; body: string }[];
    quote: string;
    source: string;
    links: Link[];
  };
  robot: {
    headline: string;
    standfirst: string;
    labels: string[];
    articles: { level: Level; headline: string; body: string; fact: string }[];
    link: Link | null;
  };
  missions: Mission[];
  winners: { title: string; places: { team: string; result: string }[] } | null;
  coming: { date: string; what: string; ours: boolean }[];
  back: {
    quiz: { q: string; a: string }[];
    bug: { code: string; question: string; answer: string };
    teaser: { headline: string; deck: string };
  };
  /**
   * Optional items a person chose to leave out so a longer language fits its pages (TB-20,
   * packages/thebuild/src/fit.ts): "news4", "did3", "names", "byline", "robotStandfirst",
   * "recordJoin", "coming3". None in English.
   */
  drops?: string[];
}

/** Pictures an issue carries (TB-9), each marked with or without a face. */
export const PICTURE_SLOTS = ['cover', 'robot', 'story', 'maker'] as const;
export type PictureSlot = (typeof PICTURE_SLOTS)[number];
export interface Picture {
  slot: PictureSlot;
  bytes: number;
  face: boolean;
  alt: string;
}

/**
 * Character limits (TB-2). The hand-off's own: news headline 45 and body 110; Learners who did it
 * headline 40 and body 160; robot articles 300 and facts 60; mission stories 150; cover line 28;
 * standfirsts 120; quiz questions 55. The rest are set so the slot fits its page at A5.
 */
export const LIMITS = {
  coverLine: 28,
  standfirst: 120,
  note: 320,
  kicker: 32,
  source: 70,
  newsHeadline: 45,
  newsBody: 110,
  didHeadline: 40,
  didBody: 130,
  pageHeadline: 40,
  makerName: 40,
  makerJob: 120,
  makerQuote: 80,
  storyHeadline: 32,
  byline: 40,
  storyBody: 700,
  stepTitle: 16,
  stepBody: 150,
  quote: 110,
  linkLabel: 60,
  robotLabel: 20,
  articleHeadline: 30,
  articleBody: 260,
  fact: 60,
  missionTitle: 30,
  missionStory: 120,
  record: 34,
  winnersTitle: 30,
  team: 16,
  result: 10,
  comingWhat: 40,
  quizQuestion: 55,
  quizAnswer: 60,
  bugLine: 32,
  bugLines: 4,
  bugQuestion: 50,
  bugAnswer: 80,
  teaserHeadline: 30
} as const;

/** How many of each the pages hold. */
export const COUNTS = {
  news: 4,
  did: 3,
  steps: 3,
  links: 2,
  labels: 3,
  missions: 4,
  places: 3,
  coming: 4
};

/** The whole issue, pictures included, stays under 1.5 MB (TB-9); one picture under 600 KB. */
export const MAX_ISSUE_BYTES = 1_500_000;
export const MAX_PICTURE_BYTES = 600_000;

/** A link to a page of our own app: a path, never another site (TB-15). */
export function linkOk(href: string): boolean {
  return /^\/(?![/\\])[^\s<>"]*$/.test(href);
}

const WORLD_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** In a language other than English every slot may run 30% longer (TB-20). */
export const STRETCH = 1.3;

/** Characters as a reader counts them (an emoji or accented letter is one). */
export const length = (s: string) => [...s].length;

export interface Context {
  /** Published worlds (content/worlds with status published, not withdrawn); omitted, not checked. */
  worlds?: ReadonlySet<string> | undefined;
  pictures?: readonly Picture[] | undefined;
  /** Learners whose every parent has opted in to their first name (TB-f); none until then. */
  namesAllowed?: ReadonlySet<string> | undefined;
  /** The edition's language: another language's limits are the English ones + 30% (TB-20). */
  lang?: string | undefined;
}

/**
 * Everything that blocks approval (TB-2, TB-3, TB-7), in plain words for the editor. Empty means
 * the issue may be approved. Over-limit slots are named with their count.
 */
export function problems(l: Learners, ctx: Context = {}): string[] {
  const out: string[] = [];
  const stretch = ctx.lang && ctx.lang !== 'en' ? STRETCH : 1;
  const text = (where: string, value: string, english: number, required = true) => {
    const max = Math.floor(english * stretch);
    const v = value.trim();
    if (!v) {
      if (required) out.push(`${where}: empty`);
    } else if (length(v) > max) out.push(`${where}: ${length(v)} characters, at most ${max}`);
  };
  const link = (where: string, k: Link) => {
    text(`${where} words`, k.label, LIMITS.linkLabel);
    if (!linkOk(k.href))
      out.push(`${where}: only a page of our app (an outside link isn't allowed)`);
  };
  const most = (where: string, n: number, max: number) => {
    if (n > max) out.push(`${where}: ${n}, at most ${max}`);
  };

  // Page 1 · Cover
  text('Cover line', l.cover.line, LIMITS.coverLine);
  text('Cover deck', l.cover.deck, LIMITS.standfirst);
  // Page 2 · Inside
  text('From Robots For All', l.note, LIMITS.note);
  most('News in brief', l.news.length, COUNTS.news);
  l.news.forEach((n, i) => {
    text(`News ${i + 1} place`, n.place, LIMITS.kicker);
    text(`News ${i + 1} headline`, n.headline, LIMITS.newsHeadline);
    text(`News ${i + 1} body`, n.body, LIMITS.newsBody);
    text(`News ${i + 1} source`, n.source, LIMITS.source);
  });
  // Page 3 · Learners who did it, Meet a maker
  most('Learners who did it', l.did.items.length, COUNTS.did);
  if (l.did.items.length > 0) {
    text('Learners who did it headline', l.did.headline, LIMITS.pageHeadline);
    text('Learners who did it standfirst', l.did.standfirst, LIMITS.standfirst);
  }
  l.did.items.forEach((d, i) => {
    text(`Story ${i + 1} kicker`, d.kicker, LIMITS.kicker);
    text(`Story ${i + 1} headline`, d.headline, LIMITS.didHeadline);
    text(`Story ${i + 1} body`, d.body, LIMITS.didBody);
    text(`Story ${i + 1} source`, d.source, LIMITS.source);
    for (const id of d.learners) {
      if (!UUID.test(id) || !ctx.namesAllowed?.has(id))
        out.push(`Story ${i + 1}: a learner's name without each parent's opt-in`);
    }
  });
  if (l.maker) {
    text('Meet a maker name', l.maker.name, LIMITS.makerName);
    text('Meet a maker job', l.maker.job, LIMITS.makerJob);
    text('Meet a maker quote', l.maker.quote, LIMITS.makerQuote);
  } else if (l.did.items.length === 0) {
    out.push('Page 3: needs Learners who did it or Meet a maker');
  }
  // Pages 4–5 · Cover story
  const s = l.story;
  text('Cover story headline', s.headline, LIMITS.storyHeadline);
  text('Cover story standfirst', s.standfirst, LIMITS.standfirst);
  text('Cover story byline', s.byline, LIMITS.byline);
  text('Cover story', s.body, LIMITS.storyBody);
  text('Pull quote', s.quote, LIMITS.quote, false);
  text('Cover story source', s.source, LIMITS.source);
  if (s.steps.length === 0) out.push('How it works: at least one step');
  most('How it works', s.steps.length, COUNTS.steps);
  s.steps.forEach((st, i) => {
    text(`Step ${i + 1} name`, st.title, LIMITS.stepTitle);
    text(`Step ${i + 1}`, st.body, LIMITS.stepBody);
  });
  most('Try it lines', s.links.length, COUNTS.links);
  s.links.forEach((k, i) => link(`Try it ${i + 1}`, k));
  // Page 6 · This month's robot
  const r = l.robot;
  text("This month's robot headline", r.headline, LIMITS.pageHeadline);
  text("This month's robot standfirst", r.standfirst, LIMITS.standfirst);
  most('Robot labels', r.labels.length, COUNTS.labels);
  r.labels.forEach((x, i) => text(`Robot label ${i + 1}`, x, LIMITS.robotLabel));
  const levels = r.articles.map((a) => a.level).join(',');
  if (levels !== LEVELS.join(',')) out.push('Robot articles: one each for Starter, Pro and Expert');
  r.articles.forEach((a) => {
    const name = a.level.charAt(0).toUpperCase() + a.level.slice(1);
    text(`${name} headline`, a.headline, LIMITS.articleHeadline);
    text(`${name} article`, a.body, LIMITS.articleBody);
    text(`${name} fact`, a.fact, LIMITS.fact);
  });
  if (r.link) link("This month's robot Try it", r.link);
  // Page 7 · Mission board
  if (l.missions.length !== COUNTS.missions) out.push('Mission board: four missions');
  l.missions.forEach((m, i) => {
    if (!WORLD_ID.test(m.world)) out.push(`Mission ${i + 1}: choose a world`);
    else if (ctx.worlds && !ctx.worlds.has(m.world))
      out.push(`Mission ${i + 1}: the world "${m.world}" isn't published`);
    if (!LEVELS.includes(m.level)) out.push(`Mission ${i + 1}: choose a level`);
    if (![1, 2, 3].includes(m.gears)) out.push(`Mission ${i + 1}: 1 to 3 gears`);
    text(`Mission ${i + 1} title`, m.title, LIMITS.missionTitle);
    text(`Mission ${i + 1} story`, m.story, LIMITS.missionStory);
    if (m.record !== null) text(`Mission ${i + 1} record`, m.record, LIMITS.record);
  });
  if (l.winners) {
    text('Winners title', l.winners.title, LIMITS.winnersTitle);
    if (l.winners.places.length === 0) out.push('Winners: at least one place, or none at all');
    most('Winners', l.winners.places.length, COUNTS.places);
    l.winners.places.forEach((p, i) => {
      text(`Place ${i + 1} team`, p.team, LIMITS.team);
      text(`Place ${i + 1} result`, p.result, LIMITS.result, false);
    });
  }
  most('Coming up', l.coming.length, COUNTS.coming);
  l.coming.forEach((c, i) => {
    if (!DATE.test(c.date)) out.push(`Coming up ${i + 1}: a date`);
    text(`Coming up ${i + 1}`, c.what, LIMITS.comingWhat);
  });
  // Page 8 · Back cover
  if (l.back.quiz.length !== 3) out.push('Quiz: three questions');
  l.back.quiz.forEach((q, i) => {
    text(`Quiz ${i + 1}`, q.q, LIMITS.quizQuestion);
    text(`Quiz answer ${i + 1}`, q.a, LIMITS.quizAnswer);
  });
  const lines = l.back.bug.code.replace(/\s+$/, '').split('\n');
  if (!l.back.bug.code.trim()) out.push('Spot the bug: empty');
  else {
    if (lines.length > LIMITS.bugLines)
      out.push(`Spot the bug: ${lines.length} lines, at most ${LIMITS.bugLines}`);
    if (lines.some((x) => length(x) > LIMITS.bugLine))
      out.push(`Spot the bug: a line over ${LIMITS.bugLine} characters`);
  }
  text('Spot the bug question', l.back.bug.question, LIMITS.bugQuestion);
  text('Spot the bug answer', l.back.bug.answer, LIMITS.bugAnswer);
  text('Next month headline', l.back.teaser.headline, LIMITS.teaserHeadline);
  text('Next month deck', l.back.teaser.deck, LIMITS.standfirst);

  // Pictures (TB-7, TB-9)
  const pictures = ctx.pictures;
  if (pictures) {
    for (const slot of ['cover', 'robot', 'story'] as const) {
      if (!pictures.some((p) => p.slot === slot))
        out.push(`Picture: the ${slot} picture is missing`);
    }
    for (const p of pictures) {
      if (p.face) out.push(`Picture (${p.slot}): marked as showing a face`);
      if (p.bytes > MAX_PICTURE_BYTES) out.push(`Picture (${p.slot}): over 600 KB`);
      if (!p.alt.trim()) out.push(`Picture (${p.slot}): describe it for screen readers`);
    }
    const total = pictures.reduce((n, p) => n + p.bytes, 0) + JSON.stringify(l).length;
    if (total > MAX_ISSUE_BYTES) out.push('The issue is over 1.5 MB');
  }
  return out;
}

/** How the pages close up empty slots (TB-3); no placeholder text is ever drawn. */
export function layout(l: Learners) {
  // A longer language's confirmed drops (TB-20): whole items, never cut words.
  const drop = new Set(l.drops ?? []);
  const shown = l.news.filter((n) => n.headline.trim());
  const news = drop.has('news4') ? shown.slice(0, COUNTS.news - 1) : shown;
  const coming = [...l.coming].sort((a, b) => a.date.localeCompare(b.date));
  return {
    /** News in brief in two columns, filled left then right, each closing up. */
    newsColumns: [news.filter((_, i) => i % 2 === 0), news.filter((_, i) => i % 2 === 1)],
    /** With fewer than three stories, Meet a maker grows. */
    did: drop.has('did3') ? l.did.items.slice(0, COUNTS.did - 1) : l.did.items,
    makerGrows:
      (drop.has('did3') ? Math.min(l.did.items.length, COUNTS.did - 1) : l.did.items.length) <
      COUNTS.did,
    /** With no outside events, Coming up lists only ours. */
    coming: drop.has('coming3') ? coming.slice(0, COUNTS.coming - 1) : coming,
    /** The names note as its question only. */
    namesShort: drop.has('names'),
    byline: !drop.has('byline'),
    robotStandfirst: !drop.has('robotStandfirst'),
    /** Each mission's record on its level line. */
    recordJoin: drop.has('recordJoin'),
    winners: l.winners && l.winners.places.length > 0 ? l.winners : null
  };
}

/** An empty learners' edition: the editor's starting point (it doesn't pass the checks). */
export function blank(): Learners {
  return {
    cover: { line: '', deck: '' },
    note: '',
    news: [],
    did: { headline: '', standfirst: '', items: [] },
    maker: null,
    story: {
      headline: '',
      standfirst: '',
      byline: '',
      body: '',
      steps: [],
      quote: '',
      source: '',
      links: []
    },
    robot: {
      headline: '',
      standfirst: '',
      labels: [],
      articles: LEVELS.map((level) => ({ level, headline: '', body: '', fact: '' })),
      link: null
    },
    missions: [],
    winners: null,
    coming: [],
    back: {
      quiz: [],
      bug: { code: '', question: '', answer: '' },
      teaser: { headline: '', deck: '' }
    }
  };
}
