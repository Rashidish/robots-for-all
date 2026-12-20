// The Build's stories in reading order (docs/specs/the-build.md TB-12, TB-18): what the reading
// view shows one at a time, with the Next box, and what the text-only view lists. Each story
// knows its page and the heading the flipbook shows for it, so tapping that box (or pressing
// Enter on its heading) opens it. The quiz answers stay out: they wait behind Show answers.
import { LEVEL_NAMES, type Learners } from '../../../../packages/thebuild/src/issue';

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

export function readingStories(
  issue: Learners,
  t: (key: string) => string,
  fill: (key: string, vars: Record<string, string | number>) => string
): Story[] {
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
      paragraphs: some(d.body, d.source)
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
