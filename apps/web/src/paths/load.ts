// Loads the learning paths (learn your way LW-14) at build time and checks them against the
// lessons and words that exist: a broken path fails the build (acceptance 7). Returns the paths
// visible in this build (published, or every one on the drafts preview) whose lessons are all live
// (an AI path hides while the AI Lab is off), leaving out withdrawn ones in production (LW-c1b).
import { getCollection } from 'astro:content';
import en from '../../../../content/i18n/en.json';
import { m } from '../i18n';
import { getLessons, showDrafts } from '../lessons/load';
import { isVisible } from '../lessons/schema';
import { LEVELS } from '../lessons/levels';
import { kitNeeded } from '../lessons/you-filters';
import { hidden } from '../withdrawn';
import { allBadges } from '../lessons/badges';
import { pathKey, pathProblems, pathSchema, type LearningPath } from './schema';

const jsonFiles = import.meta.glob<unknown>('../../../../content/paths/*/path.json', {
  eager: true,
  import: 'default'
});

const folderOf = (path: string) => path.split('/').at(-2) ?? '';

let loaded: Promise<LearningPath[]> | undefined;

/** The paths visible in this build, by level then name; checked once per build. */
export function getPaths(): Promise<LearningPath[]> {
  loaded ??= load();
  return loaded;
}

async function load(): Promise<LearningPath[]> {
  const all = await getCollection('lessons');
  const known = {
    lessons: new Map(
      all.map((l) => [
        l.id,
        { status: l.data.status, kit: kitNeeded(l.data), family: l.data.family !== null }
      ])
    ),
    words: new Set(Object.keys(en)),
    badges: new Map(allBadges().map((b) => [b.id, { status: b.status, rule: b.rule }]))
  };
  const problems: string[] = [];
  const out: LearningPath[] = [];
  for (const [file, raw] of Object.entries(jsonFiles)) {
    const found = pathProblems(raw, { ...known, folder: folderOf(file) });
    problems.push(...found);
    if (found.length === 0) out.push(pathSchema.parse(raw));
  }
  if (problems.length > 0) throw new Error(`Path problems:\n- ${problems.join('\n- ')}`);
  const live = new Set((await getLessons()).map((l) => l.id));
  return out
    .filter(
      (p) =>
        isVisible(p, showDrafts) && !hidden('path', p.id) && p.lessons.every((id) => live.has(id))
    )
    .sort(
      (a, b) =>
        LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) ||
        pathName(a.id).localeCompare(pathName(b.id))
    );
}

const word = (key: string): string =>
  (m as unknown as Record<string, (() => string) | undefined>)[key]?.() ?? key;

/** The path's words in the page's language. */
export const pathName = (id: string): string => word(pathKey(id, 'name'));
export const pathAbout = (id: string): string => word(pathKey(id, 'about'));
