// Loads the Nuggets (docs/specs/nuggets.md NG-1) at build time and checks them against the worlds,
// CAPS and words that exist: a broken Nugget fails the build. Returns the Nuggets visible in this
// build (published, or every one on the drafts preview), in the order of their bands, then name.
import en from '../../../../content/i18n/en.json';
import { capsProblems } from '../../../../packages/settings/src/caps-data';
import { worldReview } from '../../../../packages/sim/src/index';
import { encodeChecks } from '../code/lesson-checks';
import { fromFile, toFile } from '../code/files';
import type { Program } from '../../../../packages/blocks/src/index';
import { m } from '../i18n';
import { nuggetParam } from './progress';
import { BANDS, nuggetKey, nuggetProblems, nuggetSchema, type Nugget } from './schema';
import { isLabFile, labNuggetProblems, labNuggetSchema, type LabNugget } from './lab';
import { circuitFacts } from '../lab/circuits';
import {
  isMachinesFile,
  machineNuggetHref,
  machineNuggetProblems,
  machineNuggetSchema,
  type ChallengeFact,
  type MachineNugget
} from './machines';
import { topicTryIt, tryItTopics } from '../tryit/load';
import {
  isQuizFile,
  quizNuggetProblems,
  quizNuggetSchema,
  type QuizNugget,
  type QuizTool,
  type QuizTopicFact
} from './quiz';
import {
  RESERVED_IDS,
  chapterKey,
  chapterProblems,
  chapterSchema,
  chaptersProblems,
  lessonFact,
  type Chapter
} from './chapters';

const jsonFiles = import.meta.glob<unknown>('../../../../content/nuggets/*/nugget.json', {
  eager: true,
  import: 'default'
});
const startFiles = import.meta.glob<string>('../../../../content/nuggets/*/start.rfa.json', {
  eager: true,
  query: '?raw',
  import: 'default'
});
const chapterFiles = import.meta.glob<unknown>('../../../../content/nuggets/chapters/*.json', {
  eager: true,
  import: 'default'
});
const lessonFiles = import.meta.glob<string>('../../../../content/lessons/*/index.md', {
  eager: true,
  query: '?raw',
  import: 'default'
});
const topicFiles = import.meta.glob<string>(
  ['../../../../content/cyber/*/index.md', '../../../../content/ai/*/index.md'],
  { eager: true, query: '?raw', import: 'default' }
);
const moduleFiles = import.meta.glob<string>('../../../../content/courses/modules/*/index.md', {
  eager: true,
  query: '?raw',
  import: 'default'
});
const courseFiles = import.meta.glob<unknown>('../../../../content/courses/*/course.json', {
  eager: true,
  import: 'default'
});
const worldFiles = import.meta.glob<unknown>('../../../../content/worlds/*.json', {
  eager: true,
  import: 'default'
});

/** The drafts preview shows every Nugget; production only published ones (like lessons). */
const showDrafts = process.env['SHOW_DRAFTS'] !== 'false';

const folderOf = (path: string) => path.split('/').at(-2) ?? '';

function startOf(folder: string): {
  present: boolean;
  text?: string;
  problem?: string;
  python?: boolean;
} {
  const text = Object.entries(startFiles).find(([p]) => folderOf(p) === folder)?.[1];
  if (text === undefined) return { present: false };
  try {
    return { present: true, text, python: fromFile(text).python !== undefined };
  } catch (e) {
    return { present: true, text, problem: e instanceof Error ? e.message : String(e) };
  }
}

/** Every world: whether it's published (a published Nugget only uses published worlds). */
function worlds(): Map<string, { published: boolean }> {
  return new Map(
    Object.values(worldFiles).map((spec) => [
      String((spec as { id?: unknown }).id),
      { published: worldReview(spec).status === 'published' }
    ])
  );
}

/** Every problem in every Nugget, for the build and the tests. */
export function allNuggetProblems(): string[] {
  const known = { worlds: worlds(), words: en as Record<string, string>, caps: capsProblems };
  const circuits = circuitFacts();
  const challenges = challengeFacts();
  const topics = quizTopics();
  const problems = Object.entries(jsonFiles).flatMap(([file, raw]) =>
    isQuizFile(raw)
      ? quizNuggetProblems(raw, { ...known, topics, folder: folderOf(file) })
      : isLabFile(raw)
        ? labNuggetProblems(raw, { ...known, circuits, folder: folderOf(file) })
        : isMachinesFile(raw)
          ? machineNuggetProblems(raw, { ...known, challenges, folder: folderOf(file) })
          : nuggetProblems(raw, {
              ...known,
              folder: folderOf(file),
              start: startOf(folderOf(file))
            })
  );
  for (const file of Object.keys(jsonFiles))
    if ((RESERVED_IDS as readonly string[]).includes(folderOf(file)))
      problems.push(
        `nugget "${folderOf(file)}": that id is a page under /nuggets/, choose another`
      );
  return [...problems, ...allChapterProblems()];
}

const fileOf = (path: string) => (path.split('/').at(-1) ?? '').replace(/\.json$/, '');

/** Every problem in every chapter (NG-10): its Nuggets, its Build it lesson and its words. */
function allChapterProblems(): string[] {
  const nuggets = new Map(
    Object.values(jsonFiles).flatMap((raw) => {
      const n = nuggetSchema.safeParse(raw);
      if (!n.success) return [];
      return [[n.data.id, { ...n.data, python: startOf(n.data.id).python === true }] as const];
    })
  );
  const lessons = new Map(
    Object.entries(lessonFiles).flatMap(([path, md]) => {
      const fact = lessonFact(md);
      return fact ? [[folderOf(path), fact] as const] : [];
    })
  );
  const words = en as Record<string, string>;
  const problems = Object.entries(chapterFiles).flatMap(([file, raw]) =>
    chapterProblems(raw, { file: fileOf(file), nuggets, lessons, words })
  );
  const parsed = Object.values(chapterFiles).flatMap((raw) => {
    const c = chapterSchema.safeParse(raw);
    return c.success ? [c.data] : [];
  });
  return [...problems, ...chaptersProblems(parsed)];
}

let chapters: Chapter[] | undefined;

/** The chapters visible in this build, in band order, each with only its visible Nuggets. */
export function getChapters(): Chapter[] {
  if (chapters) return chapters;
  const shown = new Set(getNuggets().map((n) => n.id));
  chapters = Object.values(chapterFiles)
    .map((raw) => chapterSchema.parse(raw))
    .filter((c) => c.status === 'published' || showDrafts)
    .map((c) => ({ ...c, nuggets: c.nuggets.filter((id) => shown.has(id)) }))
    .filter((c) => c.nuggets.length > 0)
    .sort((a, b) => BANDS.indexOf(a.band) - BANDS.indexOf(b.band) || a.id.localeCompare(b.id));
  return chapters;
}

/** One of a chapter's words in the page's language. */
export function chapterWord(id: string, word: 'title' | 'setting'): string {
  const key = chapterKey(id, word);
  return (m as unknown as Record<string, (() => string) | undefined>)[key]?.() ?? key;
}

let loaded: Nugget[] | undefined;

/** The Nuggets visible in this build; throws (failing the build) if any has a problem. */
export function getNuggets(): Nugget[] {
  if (loaded) return loaded;
  const problems = allNuggetProblems();
  if (problems.length > 0) throw new Error(`Nugget problems:\n- ${problems.join('\n- ')}`);
  loaded = Object.values(jsonFiles)
    .filter((raw) => !isLabFile(raw) && !isMachinesFile(raw) && !isQuizFile(raw))
    .map((raw) => nuggetSchema.parse(raw))
    .filter((n) => n.status === 'published' || showDrafts)
    .sort(byBandThenTitle);
  return loaded;
}

const byBandThenTitle = (a: { id: string; band: Nugget['band'] }, b: typeof a) =>
  BANDS.indexOf(a.band) - BANDS.indexOf(b.band) ||
  nuggetWord(a.id, 'title').localeCompare(nuggetWord(b.id, 'title'));

let labLoaded: LabNugget[] | undefined;

/** The lab's Nuggets visible in this build (NG-i1), checked with the others by getNuggets. */
export function getLabNuggets(): LabNugget[] {
  if (labLoaded) return labLoaded;
  getNuggets();
  labLoaded = Object.values(jsonFiles)
    .filter(isLabFile)
    .map((raw) => labNuggetSchema.parse(raw))
    .filter((n) => n.status === 'published' || showDrafts)
    .sort(byBandThenTitle);
  return labLoaded;
}

/** The Nugget's starting program file (start.rfa.json), if it has one. */
export const nuggetStart = (id: string): string | undefined => startOf(id).text;

/** One of the Nugget's words in the page's language. */
export function nuggetWord(id: string, word: 'title' | 'goal' | 'tip'): string {
  const key = nuggetKey(id, word);
  return (m as unknown as Record<string, (() => string) | undefined>)[key]?.() ?? key;
}

const EMPTY_PROGRAM = {
  version: 1,
  handlers: [
    { type: 'on_start', body: [] },
    { type: 'forever', body: [] }
  ]
} as const;

/**
 * The editor link that opens the Nugget (NG-a): its starting program (or an empty one) under its
 * title, its world, its checks and the Nugget part the editor needs for the three goals.
 */
export function nuggetLink(n: Nugget): string {
  const start = nuggetStart(n.id);
  const title = nuggetWord(n.id, 'title').trim().slice(0, 60);
  const file = start ? fromFile(start) : null;
  const text = toFile(
    title,
    file ? file.program : (EMPTY_PROGRAM as unknown as Program),
    file?.python,
    file?.second
  );
  const bytes = new TextEncoder().encode(text);
  const open = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const ticks = n.band === 'adults' || n.band === 'teachers';
  const nugget = nuggetParam({ id: n.id, short: n.short, ticks, maps: n.maps });
  return `/code/#open=${open}&world=${n.world}&checks=${encodeChecks(n.checks)}&nugget=${nugget}`;
}

/** Every Try it challenge in the build, with its topic and whether that Try it is published. */
function challengeFacts(): Map<string, ChallengeFact> {
  return new Map(
    tryItTopics(true).flatMap((topic) => {
      const file = topicTryIt(topic, true);
      const published = topicTryIt(topic, false) !== null;
      return (file?.challenges ?? []).map(
        (c) => [c.id, { topic, published, targets: c.targets, changes: c.changes }] as const
      );
    })
  );
}

let machinesLoaded: MachineNugget[] | undefined;

/** The Machines Nuggets visible in this build (NG-i2), checked with the others by getNuggets. */
export function getMachineNuggets(): MachineNugget[] {
  if (machinesLoaded) return machinesLoaded;
  getNuggets();
  machinesLoaded = Object.values(jsonFiles)
    .filter(isMachinesFile)
    .map((raw) => machineNuggetSchema.parse(raw))
    .filter((n) => n.status === 'published' || showDrafts)
    .sort(byBandThenTitle);
  return machinesLoaded;
}

/** A Machines Nugget's challenge, for its link and its words. */
export function machineChallenge(n: MachineNugget): ChallengeFact {
  const c = challengeFacts().get(n.challenge);
  if (!c) throw new Error(`Nugget "${n.id}": challenge "${n.challenge}" not found`);
  return c;
}

/** The link that opens a Machines Nugget on its topic page. */
export const machineLink = (n: MachineNugget): string => machineNuggetHref(n, machineChallenge(n));

/** Every teacher course (content/courses/<id>/course.json): its module ids and whether it's published. */
function courses(): { id: string; modules: string[]; published: boolean }[] {
  return Object.values(courseFiles)
    .map((raw) => {
      const c = raw as { id?: unknown; modules?: unknown; status?: unknown };
      return {
        id: String(c.id),
        modules: Array.isArray(c.modules) ? c.modules.map(String) : [],
        published: c.status === 'published'
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Each course's module ids, by course id (the courses' own checks are in courses/load.ts). */
export function courseModuleLists(): Record<string, string[]> {
  return Object.fromEntries(courses().map((c) => [c.id, c.modules]));
}

/**
 * The page a course Nugget links to (NG-i3): its module in the first course that lists it and is
 * in this build (published, or every one on the drafts preview), or null when none is.
 */
export function courseModuleHref(module: string): string | null {
  const course = courses().find((c) => c.modules.includes(module) && (c.published || showDrafts));
  return course ? `/courses/${course.id}/${module}/` : null;
}

/** Every Cyber and AI Lab topic and course module: whether it's published (and its courses). */
function quizTopics(): Record<QuizTool, Map<string, QuizTopicFact>> {
  const out: Record<QuizTool, Map<string, QuizTopicFact>> = {
    cyber: new Map(),
    ai: new Map(),
    course: new Map()
  };
  const statusOf = (md: string) => /^status:\s*(\w+)/m.exec(md)?.[1];
  for (const [path, md] of Object.entries(topicFiles)) {
    const parts = path.split('/');
    const tool = parts.at(-3) as QuizTool;
    const id = parts.at(-2) ?? '';
    out[tool]?.set(id, { published: statusOf(md) === 'published' });
  }
  const all = courses();
  for (const [path, md] of Object.entries(moduleFiles)) {
    const id = folderOf(path);
    out.course.set(id, {
      published: statusOf(md) === 'published',
      courses: all
        .filter((c) => c.modules.includes(id))
        .map((c) => ({ id: c.id, published: c.published }))
    });
  }
  return out;
}

let quizLoaded: QuizNugget[] | undefined;

/** The Cyber, AI Lab and course quiz Nuggets in this build (NG-i2b, NG-i3), checked by getNuggets. */
export function getQuizNuggets(): QuizNugget[] {
  if (quizLoaded) return quizLoaded;
  getNuggets();
  quizLoaded = Object.values(jsonFiles)
    .filter(isQuizFile)
    .map((raw) => quizNuggetSchema.parse(raw))
    .filter((n) => n.status === 'published' || showDrafts)
    .sort(byBandThenTitle);
  return quizLoaded;
}

/** One of a quiz Nugget's words (a question or a choice) in the page's language. */
export function quizWord(key: string): string {
  return (m as unknown as Record<string, (() => string) | undefined>)[key]?.() ?? key;
}
