// The Build's stories in reading order (docs/specs/the-build.md TB-12, TB-18): what the reading
// view shows one at a time, with the Next box, and what the text-only view lists. Each story
// knows its page and the heading the flipbook shows for it, so tapping that box (or pressing
// Enter on its heading) opens it. The quiz answers stay out: they wait behind Show answers.
import { LEVEL_NAMES, LEVELS, type Learners } from '../../../../packages/thebuild/src/issue';
import { isSpecial, type Special } from '../../../../packages/thebuild/src/special';

export interface Story {
  id: string;
  page: number;
  /** The small line above the title ("Cover story"), if any. */
  kicker: string;
  /** The heading as the page prints it. */
  title: string;
  paragraphs: string[];
  /** Code to show as code (Spot the bug). */
  code?: string;
}

const split = (s: string) =>
  s
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
const some = (...xs: (string | null | undefined)[]) =>
  xs.map((x) => x?.trim() ?? '').filter(Boolean);

type T = (key: string) => string;
type Fill = (key: string, vars: Record<string, string | number>) => string;

export function readingStories(issue: Learners | Special, t: T, fill: Fill): Story[] {
  if (isSpecial(issue)) return specialStories(issue, t, fill);
  const out: Story[] = [];
  const add = (s: Story) => {
    if (s.title.trim() && (s.paragraphs.length || s.code)) out.push(s);
  };
  add({
    id: 'cover',
    page: 1,
    kicker: t('build_cover_story'),
    title: issue.cover.line,
    paragraphs: some(issue.cover.deck)
  });
  add({
    id: 'note',
    page: 2,
    kicker: '',
    title: t('build_note'),
    paragraphs: [...split(issue.note), t('build_note_sign')]
  });
  issue.news.forEach((n, i) =>
    add({
      id: `news-${i}`,
      page: 2,
      kicker: n.place,
      title: n.headline,
      paragraphs: some(n.body, n.source)
    })
  );
  issue.did.items.forEach((d, i) =>
    add({
      id: `did-${i}`,
      page: 3,
      kicker: d.kicker,
      title: d.headline,
      paragraphs: some(
        d.body,
        d.names?.length ? fill('build_did_names', { names: d.names.join(', ') }) : null,
        d.source
      )
    })
  );
  if (issue.maker)
    add({
      id: 'maker',
      page: 3,
      kicker: t('build_maker'),
      title: issue.maker.name,
      paragraphs: some(issue.maker.job, issue.maker.quote && `“${issue.maker.quote}”`)
    });
  add({
    id: 'story',
    page: 4,
    kicker: t('build_cover_story'),
    title: issue.story.headline,
    paragraphs: [
      ...some(issue.story.standfirst),
      ...split(issue.story.body),
      ...some(issue.story.source)
    ]
  });
  add({
    id: 'how',
    page: 5,
    kicker: issue.story.headline,
    title: t('build_how'),
    paragraphs: [
      ...issue.story.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.body}`),
      ...some(issue.story.quote && `“${issue.story.quote}”`)
    ]
  });
  add({
    id: 'robot',
    page: 6,
    kicker: t('build_robot'),
    title: issue.robot.headline,
    paragraphs: some(issue.robot.standfirst)
  });
  issue.robot.articles.forEach((a) =>
    add({
      id: `robot-${a.level}`,
      page: 6,
      kicker: LEVEL_NAMES[a.level],
      title: a.headline,
      paragraphs: some(a.body, a.fact && `${t('build_did_you_know')} ${a.fact}`)
    })
  );
  issue.missions.forEach((m, i) =>
    add({
      id: `mission-${i}`,
      page: 7,
      kicker: `${LEVEL_NAMES[m.level]} · ${fill('build_gears', { n: m.gears })}`,
      title: m.title,
      paragraphs: some(m.story, m.record)
    })
  );
  add({
    id: 'quiz',
    page: 8,
    kicker: t('build_quiz'),
    title: t('build_quiz_title'),
    paragraphs: issue.back.quiz.map((q, i) => `${i + 1}. ${q.q}`)
  });
  add({
    id: 'bug',
    page: 8,
    kicker: t('build_bug'),
    title: issue.back.bug.question,
    paragraphs: [],
    code: issue.back.bug.code
  });
  add({
    id: 'next',
    page: 8,
    kicker: t('build_next'),
    title: issue.back.teaser.headline,
    paragraphs: some(issue.back.teaser.deck)
  });
  return out;
}

/** A special edition's four pages in reading order (TB-21). The results table reads row by row. */
function specialStories(sp: Special, t: T, fill: Fill): Story[] {
  const out: Story[] = [];
  const add = (s: Story) => {
    if (s.title.trim() && s.paragraphs.length) out.push(s);
  };
  const world = t(`world_${sp.event.world.replaceAll('-', '_')}_name`);
  add({
    id: 'cover',
    page: 1,
    kicker: fill('build_special_band', { event: sp.event.name }),
    title: sp.cover.line,
    paragraphs: some(sp.cover.deck)
  });
  add({
    id: 'story',
    page: 2,
    kicker: sp.event.name,
    title: sp.story.headline,
    paragraphs: [
      ...some(sp.story.standfirst),
      ...split(sp.story.body),
      ...sp.story.numbers.filter((n) => n.value.trim()).map((n) => `${n.value}: ${n.label}`),
      ...some(sp.story.quote && `“${sp.story.quote}” (${sp.story.quoteBy})`)
    ]
  });
  add({
    id: 'tips',
    page: 2,
    kicker: t('build_special_tips_intro'),
    title: t('build_special_tips'),
    paragraphs: some(...sp.story.tips).map((tip, i) => `${i + 1}. ${tip}`)
  });
  add({
    id: 'missions',
    page: 3,
    kicker: t('build_special_teaser_run'),
    title: t('build_special_missions'),
    paragraphs: some(...sp.run.missions).map((m, i) => `${i + 1}. ${m}`)
  });
  add({
    id: 'results',
    page: 3,
    kicker: '',
    title: t('build_special_results'),
    paragraphs: [
      ...sp.run.results.map(
        (r, i) =>
          `${r.rank}. ${r.team}${i === 0 ? ` (${t('build_special_winner')})` : ''} · ${r.where} · ${r.time} · ${r.points} ${t('build_special_points')}`
      ),
      ...some(sp.run.scoring && fill('build_special_scoring', { rule: sp.run.scoring }))
    ]
  });
  add({
    id: 'turn',
    page: 4,
    kicker: t('build_special_teaser_turn'),
    title: t('build_special_turn_title'),
    paragraphs: [
      `${fill('build_special_turn_body', { world })} ${LEVELS.map((l) => LEVEL_NAMES[l]).join(' · ')}`,
      ...some(sp.back.record && `${t('build_special_record')}: ${sp.back.record}`)
    ]
  });
  add({
    id: 'thanks',
    page: 4,
    kicker: '',
    title: t('build_special_thanks'),
    paragraphs: [...some(sp.back.teams.join(' · ')), t('build_special_thanks_line')]
  });
  add({
    id: 'next',
    page: 4,
    kicker: t('build_special_next'),
    title: sp.back.next.headline,
    paragraphs: some(sp.back.next.deck)
  });
  return out;
}
