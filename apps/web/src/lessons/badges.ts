// Badges (M5 spec FR-17): content/badges/<id>.json, each with its artwork <id>.svg (no words) and
// its words badge_<id>_name and badge_<id>_about. Checked when the site is built: a badge with a
// mistake, a missing picture or missing words fails the build. A published badge must be
// earnable from the lessons (and Try it challenges) that are live; a draft one from any.
import {
  type Badge,
  type ChallengeFacts,
  checkBadge,
  type LessonFacts
} from '../../../../packages/badges/src/badge';
import en from '../../../../content/i18n/en.json';

const files = import.meta.glob<unknown>('../../../../content/badges/*.json', {
  eager: true,
  import: 'default'
});
const art = import.meta.glob<string>('../../../../content/badges/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default'
});
const fileName = (p: string) => p.split('/').pop() ?? p;

/** The words key part for a badge id: first-build → first_build. */
export const badgeKey = (id: string) => id.replace(/-/g, '_');

export function allBadges(): Badge[] {
  return Object.values(files) as Badge[];
}

/** The badge's artwork (SVG text). */
export function badgeArt(id: string): string | undefined {
  return Object.entries(art).find(([p]) => fileName(p) === `${id}.svg`)?.[1];
}

/** Badges to show and award: published ones, or every one in the drafts preview. */
export const liveBadges = (showDrafts: boolean): Badge[] =>
  allBadges()
    .filter((b) => showDrafts || b.status === 'published')
    .sort((a, b) => a.id.localeCompare(b.id));

/** The badge for finishing a coding adventure chapter (NG-10), if it has one. */
export const chapterBadge = (chapter: string, showDrafts: boolean): Badge | undefined =>
  liveBadges(showDrafts).find((b) => b.rule.kind === 'chapter_done' && b.rule.chapter === chapter);

// Coding adventure chapters (nuggets NG-10), for chapter badges: read as files here, since the
// Nugget loader reads the lessons.
const chapterFiles = import.meta.glob<{ id: string; status: string }>(
  '../../../../content/nuggets/chapters/*.json',
  { eager: true, import: 'default' }
);

/** The chapters a chapter badge may name: every one, and the published ones. */
export function badgeChapters(): { all: string[]; live: string[] } {
  const chapters = Object.values(chapterFiles);
  return {
    all: chapters.map((c) => c.id),
    live: chapters.filter((c) => c.status === 'published').map((c) => c.id)
  };
}

/** Every problem in every badge file. */
export function badgeProblems(
  all: LessonFacts[],
  live: LessonFacts[],
  challenges: { all: ChallengeFacts[]; live: ChallengeFacts[] },
  chapters: { all: string[]; live: string[] }
): string[] {
  const words = en as Record<string, string>;
  const problems: string[] = [];
  for (const [path, spec] of Object.entries(files)) {
    const file = fileName(path);
    const status = (spec as { status?: unknown }).status;
    const published = status === 'published';
    for (const p of checkBadge(
      spec,
      published ? live : all,
      published ? challenges.live : challenges.all,
      published ? chapters.live : chapters.all
    )) {
      problems.push(`content/badges/${file}: ${p.path}: ${p.message}`);
    }
    const id = String((spec as { id?: unknown }).id);
    if (`${id}.json` !== file)
      problems.push(`content/badges/${file}: $.id must match the file name`);
    const svg = badgeArt(id);
    if (!svg) problems.push(`content/badges/${file}: artwork content/badges/${id}.svg is missing`);
    else if (/<text[\s>]/.test(svg)) {
      problems.push(`content/badges/${id}.svg: badge pictures carry no words`);
    }
    // Certificates draw the picture as PDF shapes (apps/cert/src/svg.ts): only these elements.
    const other = [...(svg ?? '').matchAll(/<([a-zA-Z]+)\b/g)]
      .map((m) => m[1] ?? '')
      .filter((t) => !['svg', 'g', 'path', 'circle', 'rect'].includes(t));
    if (svg && other.length) {
      problems.push(
        `content/badges/${id}.svg: certificates can draw only svg, g, path, circle and rect (found ${[...new Set(other)].join(', ')})`
      );
    }
    for (const part of ['name', 'about']) {
      if (!words[`badge_${badgeKey(id)}_${part}`]) {
        problems.push(`content/badges/${file}: words badge_${badgeKey(id)}_${part} are missing`);
      }
    }
  }
  return problems;
}
