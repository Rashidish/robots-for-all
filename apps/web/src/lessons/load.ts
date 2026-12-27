// Loads visible lessons and enforces the rules that need the lesson body or folder name.
import { getCollection, type CollectionEntry } from 'astro:content';
import { findTemplate } from '../templates/load';
import { findProgram } from './programs';
import { checkHome, checkLinks, checkPrimm, HOME_STEP, isVisible } from './schema';
import { homeQuestionsProblems } from '../../../../packages/settings/src/home-questions';
import homeQuestions from '../../../../content/home/questions.json';
import languageList from '../../../../content/i18n/languages.json';
import { isOff } from '../withdrawn';
import { aiLabShown } from '../site';
import { languageProblems } from './languages';
import { badgeProblems } from './badges';

// Coding adventure chapters (nuggets NG-10), for chapter badges: read as files here, since the
// Nugget loader reads the lessons.
const chapterFiles = import.meta.glob<{ id: string; status: string }>(
  '../../../../content/nuggets/chapters/*.json',
  { eager: true, import: 'default' }
);
import { seasonProblems } from './seasons';
import { worldIds, worldProblems } from './worlds';
import { circuitIds, circuitsProblems } from '../lab/circuits';
import { guidesProblems } from '../guides/load';
import { videosProblems } from '../videos/load';
import { controllerProfiles, controllersProblems } from '../lab/controllers';
import { tryItChallenges, tryItsProblems, tryItTopics } from '../tryit/load';
import { juniorMissions, juniorProblems } from '../junior/missions';
import { storyContentProblems } from '../junior/stories';
import { capsReportLines } from '../caps/report';
import { lessonLevel, levelReport } from './levels';

export type LessonEntry = CollectionEntry<'lessons'>;

/** Production builds set SHOW_DRAFTS=false so only published lessons go live (ADR-0004 rule 4).
 * Read from the build environment (this code only runs at build time, never in the browser). */
export const showDrafts = process.env['SHOW_DRAFTS'] !== 'false';

/** What the badge rules need to know about a lesson (packages/badges); stage for Python lessons. */
export const lessonFacts = (l: LessonEntry) => ({
  id: l.id,
  phase: l.data.phase,
  mechanism: l.data.mechanism,
  ...(l.data.stage ? { stage: l.data.stage } : {}),
  // Learn your way level badges count lessons by level (LW-9).
  level: lessonLevel(l.data)
});

let levelsReported = false;

export async function getLessons(): Promise<LessonEntry[]> {
  const all = await getCollection('lessons');
  const ids = new Set(all.map((l) => l.id));
  const problems: string[] = [];
  for (const lesson of all) {
    if (lesson.data.id !== lesson.id) {
      problems.push(`${lesson.id}: front matter id "${lesson.data.id}" must match the folder name`);
    }
    for (const p of checkPrimm(lesson.body ?? '', lesson.data.phase))
      problems.push(`${lesson.id}: ${p}`);
    for (const p of checkLinks(lesson.data, ids)) problems.push(`${lesson.id}: ${p}`);
    for (const p of checkHome(lesson.body ?? '', lesson.data.phase, lesson.data.home_question))
      problems.push(`${lesson.id}: ${p}`);
    for (const name of lesson.data.templates) {
      if (!findTemplate(lesson.id, name)) {
        problems.push(
          `${lesson.id}: template "${name}" not found in content/projects/${lesson.id}/templates/`
        );
      }
    }
  }
  for (const lesson of all) {
    const name = lesson.data.starter_program;
    if (!name) continue;
    try {
      if (!findProgram(lesson.id, name)) {
        problems.push(
          `${lesson.id}: starter program "${name}" not found in content/lessons/${lesson.id}/programs/`
        );
      }
    } catch (err) {
      problems.push(
        `${lesson.id}: starter program "${name}" is not a valid program (${String(err)})`
      );
    }
  }
  // Robot worlds are content too: a broken world, or a lesson naming one that doesn't exist,
  // fails the build (M4 spec FR-4, FR-8).
  problems.push(
    ...worldProblems(),
    ...circuitsProblems(),
    // How-to guides point at controls the tools really have (guides GD-2).
    ...guidesProblems(),
    // Orientation videos: light, our own, captioned (board care OV-1 to OV-6).
    ...videosProblems(),
    ...controllersProblems(),
    // Machines topics' Try its (machines spec §14, TI-2).
    ...tryItsProblems(),
    ...seasonProblems(),
    ...languageProblems(),
    ...juniorProblems(),
    ...storyContentProblems(),
    // CAPS codes of every lesson, topic and recipe read against the reference (CR-6).
    ...(await capsReportLines(all))
  );
  // National weekly questions for parents (parent engagement PE-2): each lesson they point to has
  // a Try at home section and fits the band.
  const homeLessons = new Map(
    all
      .filter((l) => new RegExp(`^##\\s+${HOME_STEP}\\s*$`, 'm').test(l.body ?? ''))
      .map((l) => [l.id, l.data.grades] as const)
  );
  problems.push(
    ...homeQuestionsProblems(
      homeQuestions,
      languageList.languages.map((l) => l.code),
      homeLessons
    ).problems.map((p) => `content/home/questions.json: ${p}`)
  );
  const worlds = worldIds();
  const circuits = circuitIds();
  const boards = controllerProfiles();
  const driven = new Set(tryItTopics(true));
  const missions = new Set(juniorMissions().map((j) => j.id));
  for (const lesson of all) {
    for (const id of [...lesson.data.junior_missions, ...lesson.data.junior_check]) {
      if (!missions.has(id))
        problems.push(`${lesson.id}: mission "${id}" not found in content/junior/`);
    }
    if (lesson.data.lab && !circuits.has(lesson.data.lab))
      problems.push(
        `${lesson.id}: lab circuit "${lesson.data.lab}" not found in content/circuits/`
      );
    const world = lesson.data.world;
    if (world && !worlds.has(world)) {
      problems.push(`${lesson.id}: world "${world}" not found in content/worlds/`);
    }
    if (world && !lesson.data.starter_program) {
      problems.push(`${lesson.id}: world "${world}" needs a starter_program to open it with`);
    }
    // The controllers it works with (EL-35): each a profile in content/controllers.
    for (const c of lesson.data.controllers)
      if (!(c in boards))
        problems.push(`${lesson.id}: controller "${c}" not found in content/controllers/`);
    // The Try it machine the starter program's motor turns (machines TI-16).
    const drive = lesson.data.machine_drive;
    if (drive && !driven.has(drive))
      problems.push(`${lesson.id}: machine_drive "${drive}" has no Try it in content/machines/`);
    if (drive && !lesson.data.starter_program)
      problems.push(`${lesson.id}: machine_drive "${drive}" needs a starter_program to drive it`);
  }
  if (problems.length > 0) {
    throw new Error(`Lesson problems:\n- ${problems.join('\n- ')}`);
  }
  // Junior lessons list by grade, then along their chain of prerequisites (the lesson that comes
  // after its prerequisites comes later).
  const byId = new Map(all.map((l) => [l.id, l]));
  const depth = (l: LessonEntry, seen = new Set<string>()): number => {
    if (seen.has(l.id)) return 0;
    seen.add(l.id);
    const before = l.data.prerequisites.flatMap((id) => byId.get(id) ?? []);
    return before.length ? 1 + Math.max(...before.map((p) => depth(p, seen))) : 0;
  };
  const rank = (l: LessonEntry) =>
    l.data.phase === 0 ? Math.min(...l.data.grades) * 100 + depth(l) : 0;
  const visible = all
    .filter((l) => isVisible(l.data, showDrafts) && !(isOff('lesson', l.id) && !showDrafts))
    // AI lessons (AI Lab AI-3): gone while the AI Lab is off; nothing is deleted.
    .filter((l) => l.data.ai.length === 0 || aiLabShown())
    .sort((a, b) => a.data.phase - b.data.phase || rank(a) - rank(b) || a.id.localeCompare(b.id));
  // Badges (M5 FR-17): a published badge must be earnable from the lessons that are live.
  const facts = (list: LessonEntry[]) => list.map((l) => lessonFacts(l));
  const live = facts(all.filter((l) => l.data.status === 'published' && !isOff('lesson', l.id)));
  const chapters = Object.values(chapterFiles);
  const badgeIssues = badgeProblems(
    facts(all),
    live,
    { all: tryItChallenges(true), live: tryItChallenges(false) },
    {
      all: chapters.map((c) => c.id),
      live: chapters.filter((c) => c.status === 'published').map((c) => c.id)
    }
  );
  if (badgeIssues.length > 0) throw new Error(`Badge problems:\n- ${badgeIssues.join('\n- ')}`);
  // Each lesson's level, once per build, so reviewers can spot odd ones (learn your way LW-8).
  if (!levelsReported) {
    levelsReported = true;
    console.info(
      `Lesson levels:\n  ${levelReport(visible.map((l) => ({ ...l.data, id: l.id }))).join('\n  ')}`
    );
  }
  return visible;
}
