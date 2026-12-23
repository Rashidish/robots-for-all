// The issue editor's fixed slots (TB-2, TB-10): every slot of the learners' edition as one form
// field, grouped by page, with its character limit. The back office draws the fields from
// `editorPages` and reads them back with `readForm`; a row left empty closes up (TB-3).
import { DROPS } from './fit';
import { COUNTS, LEVELS, LIMITS, type Learners, type Level, type Mission, STRETCH } from './issue';
import { clock } from './special';

export { clock };

export interface Field {
  name: string;
  label: string;
  value: string;
  /** Characters allowed; for code, characters per line. */
  max: number;
  kind: 'text' | 'area' | 'level' | 'gears' | 'date' | 'ours' | 'world' | 'code' | 'learners';
}
export interface EditorPage {
  title: string;
  fields: Field[];
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Learners one story may name (TB-f2). */
export const NAMED_MAX = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LEVEL_NAMES: Record<Level, string> = { starter: 'Starter', pro: 'Pro', expert: 'Expert' };

/**
 * The form, page by page, filled from an issue. In a language other than English every limit is
 * the English one + 30% (TB-20).
 */
export function editorPages(l: Learners, lang = 'en'): EditorPage[] {
  const stretch = lang === 'en' ? 1 : STRETCH;
  const f = (
    name: string,
    label: string,
    value: string | null | undefined,
    max: number,
    kind: Field['kind'] = 'text'
  ): Field => ({
    name,
    label,
    value: value ?? '',
    max: kind === 'code' ? max : Math.floor(max * stretch),
    kind
  });
  return [
    {
      title: 'Page 1 · Cover',
      fields: [
        f('cover.line', 'Cover line', l.cover.line, LIMITS.coverLine),
        f('cover.deck', 'Cover deck', l.cover.deck, LIMITS.standfirst, 'area')
      ]
    },
    {
      title: 'Page 2 · From Robots For All and News in brief',
      fields: [
        f('note', 'From Robots For All', l.note, LIMITS.note, 'area'),
        ...range(COUNTS.news).flatMap((i) => {
          const n = l.news[i];
          return [
            f(`news.${i}.place`, `News ${i + 1} place`, n?.place, LIMITS.kicker),
            f(`news.${i}.headline`, `News ${i + 1} headline`, n?.headline, LIMITS.newsHeadline),
            f(`news.${i}.body`, `News ${i + 1} body`, n?.body, LIMITS.newsBody, 'area'),
            f(`news.${i}.source`, `News ${i + 1} source`, n?.source, LIMITS.source)
          ];
        })
      ]
    },
    {
      title: 'Page 3 · Learners who did it and Meet a maker',
      fields: [
        f('did.headline', 'Learners who did it headline', l.did.headline, LIMITS.pageHeadline),
        f('did.standfirst', 'Standfirst', l.did.standfirst, LIMITS.standfirst, 'area'),
        ...range(COUNTS.did).flatMap((i) => {
          const d = l.did.items[i];
          return [
            f(`did.${i}.kicker`, `Story ${i + 1} kicker`, d?.kicker, LIMITS.kicker),
            f(`did.${i}.headline`, `Story ${i + 1} headline`, d?.headline, LIMITS.didHeadline),
            f(
              `did.${i}.body`,
              `Story ${i + 1} body (team and school)`,
              d?.body,
              LIMITS.didBody,
              'area'
            ),
            f(`did.${i}.source`, `Story ${i + 1} source`, d?.source, LIMITS.source),
            // TB-f2: up to three learners by id, from those every parent said yes to.
            f(
              `did.${i}.learners`,
              `Story ${i + 1} learners named by first name`,
              d?.learners.join(','),
              NAMED_MAX,
              'learners'
            )
          ];
        }),
        f('maker.name', 'Meet a maker name', l.maker?.name, LIMITS.makerName),
        f('maker.job', 'Meet a maker job', l.maker?.job, LIMITS.makerJob, 'area'),
        f('maker.quote', 'Meet a maker quote', l.maker?.quote, LIMITS.makerQuote)
      ]
    },
    {
      title: 'Pages 4 and 5 · Cover story',
      fields: [
        f('story.headline', 'Headline', l.story.headline, LIMITS.storyHeadline),
        f('story.standfirst', 'Standfirst', l.story.standfirst, LIMITS.standfirst, 'area'),
        f('story.byline', 'Byline', l.story.byline, LIMITS.byline),
        f(
          'story.body',
          'Story (a blank line between paragraphs)',
          l.story.body,
          LIMITS.storyBody,
          'area'
        ),
        ...range(COUNTS.steps).flatMap((i) => [
          f(
            `story.step.${i}.title`,
            `How it works ${i + 1} name`,
            l.story.steps[i]?.title,
            LIMITS.stepTitle
          ),
          f(
            `story.step.${i}.body`,
            `How it works ${i + 1}`,
            l.story.steps[i]?.body,
            LIMITS.stepBody,
            'area'
          )
        ]),
        f('story.quote', 'Pull quote (optional)', l.story.quote, LIMITS.quote, 'area'),
        f('story.source', 'Source', l.story.source, LIMITS.source),
        ...range(COUNTS.links).flatMap((i) => [
          f(
            `story.link.${i}.label`,
            `Try it ${i + 1} words`,
            l.story.links[i]?.label,
            LIMITS.linkLabel
          ),
          f(
            `story.link.${i}.href`,
            `Try it ${i + 1} page of our app (starts with /)`,
            l.story.links[i]?.href,
            200
          )
        ])
      ]
    },
    {
      title: 'Page 6 · This month’s robot',
      fields: [
        f('robot.headline', 'Headline', l.robot.headline, LIMITS.pageHeadline),
        f('robot.standfirst', 'Standfirst', l.robot.standfirst, LIMITS.standfirst, 'area'),
        ...range(COUNTS.labels).map((i) =>
          f(`robot.label.${i}`, `Picture label ${i + 1}`, l.robot.labels[i], LIMITS.robotLabel)
        ),
        ...LEVELS.flatMap((level) => {
          const a = l.robot.articles.find((x) => x.level === level);
          const name = LEVEL_NAMES[level];
          return [
            f(`robot.${level}.headline`, `${name} headline`, a?.headline, LIMITS.articleHeadline),
            f(`robot.${level}.body`, `${name} article`, a?.body, LIMITS.articleBody, 'area'),
            f(`robot.${level}.fact`, `${name} fact`, a?.fact, LIMITS.fact)
          ];
        }),
        f('robot.link.label', 'Try it words', l.robot.link?.label, LIMITS.linkLabel),
        f('robot.link.href', 'Try it page of our app (starts with /)', l.robot.link?.href, 200)
      ]
    },
    {
      title: 'Page 7 · Mission board, winners and Coming up',
      fields: [
        ...range(COUNTS.missions).flatMap((i) => {
          const m = l.missions[i];
          return [
            f(`mission.${i}.world`, `Mission ${i + 1} world`, m?.world, 60, 'world'),
            f(`mission.${i}.level`, `Mission ${i + 1} level`, m?.level, 10, 'level'),
            f(`mission.${i}.gears`, `Mission ${i + 1} gears`, m ? String(m.gears) : '', 1, 'gears'),
            f(`mission.${i}.title`, `Mission ${i + 1} title`, m?.title, LIMITS.missionTitle),
            f(
              `mission.${i}.story`,
              `Mission ${i + 1} story`,
              m?.story,
              LIMITS.missionStory,
              'area'
            ),
            f(
              `mission.${i}.record`,
              `Mission ${i + 1} record to beat (optional)`,
              m?.record,
              LIMITS.record
            )
          ];
        }),
        f('winners.title', 'Winners title (optional)', l.winners?.title, LIMITS.winnersTitle),
        ...range(COUNTS.places).flatMap((i) => [
          f(`winners.${i}.team`, `Place ${i + 1} team`, l.winners?.places[i]?.team, LIMITS.team),
          f(
            `winners.${i}.result`,
            `Place ${i + 1} time or score (optional)`,
            l.winners?.places[i]?.result,
            LIMITS.result
          )
        ]),
        ...range(COUNTS.coming).flatMap((i) => {
          const c = l.coming[i];
          return [
            f(`coming.${i}.date`, `Coming up ${i + 1} date`, c?.date, 10, 'date'),
            f(`coming.${i}.what`, `Coming up ${i + 1}`, c?.what, LIMITS.comingWhat),
            f(
              `coming.${i}.ours`,
              `Coming up ${i + 1} is ours`,
              c ? (c.ours ? 'yes' : 'no') : 'yes',
              3,
              'ours'
            )
          ];
        })
      ]
    },
    {
      title: 'Page 8 · Back cover',
      fields: [
        ...range(3).flatMap((i) => [
          f(`quiz.${i}.q`, `Quiz ${i + 1}`, l.back.quiz[i]?.q, LIMITS.quizQuestion),
          f(`quiz.${i}.a`, `Quiz answer ${i + 1}`, l.back.quiz[i]?.a, LIMITS.quizAnswer)
        ]),
        f('bug.code', 'Spot the bug: the code', l.back.bug.code, LIMITS.bugLine, 'code'),
        f('bug.question', 'Spot the bug question', l.back.bug.question, LIMITS.bugQuestion),
        f('bug.answer', 'Spot the bug answer', l.back.bug.answer, LIMITS.bugAnswer),
        f('teaser.headline', 'Next month headline', l.back.teaser.headline, LIMITS.teaserHeadline),
        f('teaser.deck', 'Next month deck', l.back.teaser.deck, LIMITS.standfirst, 'area')
      ]
    }
  ];
}

/**
 * The issue from the form. Rows with every field empty are left out (they close up). A story's
 * named learners come as `did.<i>.learners.<k>` (ids; TB-f2), checked against every parent's yes
 * at approval.
 */
export function readForm(get: (name: string) => string | null | undefined): Learners {
  const v = (name: string) => (get(name) ?? '').replace(/\r\n/g, '\n').trim();
  const any = (...xs: string[]) => xs.some((x) => x !== '');
  const level = (s: string): Level =>
    (LEVELS as readonly string[]).includes(s) ? (s as Level) : 'starter';
  const news = range(COUNTS.news)
    .map((i) => ({
      place: v(`news.${i}.place`),
      headline: v(`news.${i}.headline`),
      body: v(`news.${i}.body`),
      source: v(`news.${i}.source`)
    }))
    .filter((n) => any(n.place, n.headline, n.body, n.source));
  const did = range(COUNTS.did)
    .map((i) => ({
      kicker: v(`did.${i}.kicker`),
      headline: v(`did.${i}.headline`),
      body: v(`did.${i}.body`),
      source: v(`did.${i}.source`),
      learners: [...new Set(range(NAMED_MAX).map((k) => v(`did.${i}.learners.${k}`)))].filter((x) =>
        UUID.test(x)
      )
    }))
    .filter((d) => any(d.kicker, d.headline, d.body, d.source));
  const maker = { name: v('maker.name'), job: v('maker.job'), quote: v('maker.quote') };
  const steps = range(COUNTS.steps)
    .map((i) => ({ title: v(`story.step.${i}.title`), body: v(`story.step.${i}.body`) }))
    .filter((s) => any(s.title, s.body));
  const links = range(COUNTS.links)
    .map((i) => ({ label: v(`story.link.${i}.label`), href: v(`story.link.${i}.href`) }))
    .filter((k) => any(k.label, k.href));
  const robotLink = { label: v('robot.link.label'), href: v('robot.link.href') };
  const missions: Mission[] = range(COUNTS.missions)
    .map((i) => {
      const gears = Number(v(`mission.${i}.gears`));
      return {
        world: v(`mission.${i}.world`),
        level: level(v(`mission.${i}.level`)),
        gears: (gears === 2 || gears === 3 ? gears : 1) as 1 | 2 | 3,
        title: v(`mission.${i}.title`),
        story: v(`mission.${i}.story`),
        record: v(`mission.${i}.record`) || null
      };
    })
    .filter((m) => any(m.world, m.title, m.story));
  const places = range(COUNTS.places)
    .map((i) => ({ team: v(`winners.${i}.team`), result: v(`winners.${i}.result`) }))
    .filter((p) => any(p.team, p.result));
  const winnersTitle = v('winners.title');
  // The drops a person confirmed so a longer language fits (TB-20): ticked as drop.<name>.
  const drops = DROPS.filter((d) => v(`drop.${d}`) === 'yes');
  return {
    cover: { line: v('cover.line'), deck: v('cover.deck') },
    note: v('note'),
    news,
    did: { headline: v('did.headline'), standfirst: v('did.standfirst'), items: did },
    maker: any(maker.name, maker.job, maker.quote) ? maker : null,
    story: {
      headline: v('story.headline'),
      standfirst: v('story.standfirst'),
      byline: v('story.byline'),
      body: v('story.body'),
      steps,
      quote: v('story.quote'),
      source: v('story.source'),
      links
    },
    robot: {
      headline: v('robot.headline'),
      standfirst: v('robot.standfirst'),
      labels: range(COUNTS.labels)
        .map((i) => v(`robot.label.${i}`))
        .filter(Boolean),
      articles: LEVELS.map((lv) => ({
        level: lv,
        headline: v(`robot.${lv}.headline`),
        body: v(`robot.${lv}.body`),
        fact: v(`robot.${lv}.fact`)
      })),
      link: any(robotLink.label, robotLink.href) ? robotLink : null
    },
    missions,
    winners: any(winnersTitle) || places.length ? { title: winnersTitle, places } : null,
    coming: range(COUNTS.coming)
      .map((i) => ({
        date: v(`coming.${i}.date`),
        what: v(`coming.${i}.what`),
        ours: v(`coming.${i}.ours`) !== 'no'
      }))
      .filter((c) => any(c.date, c.what)),
    back: {
      quiz: range(3)
        .map((i) => ({ q: v(`quiz.${i}.q`), a: v(`quiz.${i}.a`) }))
        .filter((q) => any(q.q, q.a)),
      bug: {
        // Code keeps its indentation; only trailing blank lines go.
        code: (get('bug.code') ?? '').replace(/\r\n/g, '\n').trimEnd(),
        question: v('bug.question'),
        answer: v('bug.answer')
      },
      teaser: { headline: v('teaser.headline'), deck: v('teaser.deck') }
    },
    ...(drops.length ? { drops } : {})
  };
}

/** What Draft from this month knows (migration 0138 and 0326). */
export interface MonthFacts {
  competitions: { name: string; opens_at: string; closes_at: string }[];
  results: {
    competition: string;
    places: {
      place: number;
      kind: 'team' | 'learner' | 'adult';
      name: string | null;
      organisation: string | null;
    }[];
  }[];
}
export interface WorldRecord {
  world: string;
  competition: string;
  team: string | null;
  school: string | null;
  time_ms: number | null;
  score: number | null;
}

const clip = (s: string, max: number) =>
  [...s].length > max ? [...s].slice(0, max - 1).join('') + '…' : s;

/**
 * Draft from this month (TB-10): the records to beat on the picked worlds, the month's winners
 * (teams only: a learner is "a learner from <school>", TB-3) and our own competitions in Coming up.
 * Everything marketing writes for the issue (cover, note, stories, robot, quiz) is kept as typed.
 */
export function draftMonth(
  l: Learners,
  facts: MonthFacts,
  records: WorldRecord[],
  today = new Date().toISOString().slice(0, 10)
): Learners {
  const missions = l.missions.map((m) => {
    const r = records.find((x) => x.world === m.world);
    if (!r) return m;
    const who = r.team ?? (r.school ? `a team from ${r.school}` : null);
    const what = r.time_ms !== null ? clock(r.time_ms) : `${r.score} points`;
    return {
      ...m,
      record: clip(who ? `${who} · ${what}` : what, LIMITS.record)
    };
  });
  const result = facts.results.find((r) => r.places.length > 0);
  const winners = result
    ? {
        title: clip(result.competition, LIMITS.winnersTitle),
        places: result.places
          .filter((p) => p.place >= 1 && p.place <= 3)
          .slice(0, COUNTS.places)
          .map((p) => ({
            team: clip(
              p.kind === 'team' && p.name
                ? p.name
                : (p.organisation ?? (p.kind === 'adult' ? 'An adult' : 'A learner')),
              LIMITS.team
            ),
            // The page numbers the places; the time is typed from the leaderboard when wanted.
            result: ''
          }))
      }
    : l.winners;
  const outside = l.coming.filter((c) => !c.ours);
  const ours = facts.competitions.map((c) => ({
    // Open already: the closing date is the one to know.
    date: c.opens_at.slice(0, 10) < today ? c.closes_at.slice(0, 10) : c.opens_at.slice(0, 10),
    what: clip(c.name, LIMITS.comingWhat),
    ours: true
  }));
  const coming = [...ours, ...outside]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, COUNTS.coming);
  return { ...l, missions, winners, coming };
}

/** A queued Wider world item a newsletter writer marked child-safe for a learners' slot (TB-g). */
export interface LearnersCard {
  id: string;
  slot: 'news' | 'did' | 'coming';
  headline: string;
  lines: string;
  place: string | null;
  date: string | null;
  /** Where it came from, as words (never a link: the learners' edition has no outside links). */
  source: string | null;
}

/**
 * Add child-safe cards (TB-6, TB-g): queued child-safe intake cards fill the empty rows of News in
 * brief, Learners who did it and Coming up, oldest first, as written. Nothing is clipped, so a card
 * longer than its slot shows the slot's warning for a person to shorten; a card already in the
 * issue (same headline) isn't added twice; Coming up stays in date order. Returns the ids used.
 */
export function fillFromCards(
  l: Learners,
  cards: readonly LearnersCard[]
): { learners: Learners; used: string[] } {
  const used: string[] = [];
  const news = [...l.news];
  const items = [...l.did.items];
  const coming = [...l.coming];
  const has = (headline: string) =>
    news.some((n) => n.headline === headline) ||
    items.some((d) => d.headline === headline) ||
    coming.some((c) => c.what === headline);
  for (const c of cards) {
    const headline = c.headline.trim();
    if (!headline || has(headline)) continue;
    const source = c.source ?? '';
    if (c.slot === 'news' && news.length < COUNTS.news) {
      news.push({ place: c.place ?? '', headline, body: c.lines.trim(), source });
    } else if (c.slot === 'did' && items.length < COUNTS.did) {
      items.push({ kicker: c.place ?? '', headline, body: c.lines.trim(), source, learners: [] });
    } else if (c.slot === 'coming' && c.date && coming.length < COUNTS.coming) {
      coming.push({ date: c.date, what: headline, ours: false });
    } else continue;
    used.push(c.id);
  }
  coming.sort((a, b) => a.date.localeCompare(b.date));
  return { learners: { ...l, news, did: { ...l.did, items }, coming }, used };
}
