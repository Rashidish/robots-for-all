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
import { moduleShown } from '../site';
import { givenPosts, type PostsWorld } from './given-posts';
import { nuggetParam } from './progress';
import {
  BANDS,
  nuggetKey,
  nuggetListed,
  nuggetProblems,
  nuggetSchema,
  type Nugget
} from './schema';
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
  sameQuestion,
  type QuizNugget,
  type QuizTool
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
  [
    '../../../../content/cyber/*/index.md',
    '../../../../content/ai/*/index.md',
    '../../../../content/courses/modules/*/index.md'
  ],
  { eager: true, query: '?raw', import: 'default' }
);
// Teacher courses (NG-i3): which courses list a module, and the final-check banks.
const courseFiles = import.meta.glob<unknown>('../../../../content/courses/*/course.json', {
  eager: true,
  import: 'default'
});
const bankFiles = import.meta.glob<unknown>('../../../../content/courses/*/questions.json', {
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
  code?: string;
} {
  const text = Object.entries(startFiles).find(([p]) => folderOf(p) === folder)?.[1];
  if (text === undefined) return { present: false };
  try {
    const code = fromFile(text).python;
    return { present: true, text, python: code !== undefined, ...(code ? { code } : {}) };
  } catch (e) {
    return { present: true, text, problem: e instanceof Error ? e.message : String(e) };
  }
}

/** Every world: whether it's published (a published Nugget only uses published worlds). */
function worlds(): Map<string, { published: boolean; maze: boolean; posts: boolean }> {
  return new Map(
    Object.values(worldFiles).map((spec) => [
      String((spec as { id?: unknown }).id),
      {
        published: worldReview(spec).status === 'published',
        maze: typeof (spec as { maze?: unknown }).maze === 'object',
        posts: givenPosts(spec as PostsWorld) !== null
      }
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
      ? quizNuggetProblems(raw, {
          ...known,
          topics,
          inPublishedCourse: (id) => coursesListing(id).some((c) => c.status === 'published'),
          marked: markedQuestions(),
          folder: folderOf(file)
        })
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
    // A level that trains a model (NG-14) is behind the AI Lab's switches.
    .filter((n) => nuggetListed(n, showDrafts || moduleShown('ai_lab')))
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
  const nugget = nuggetParam({
    id: n.id,
    short: n.short,
    ticks,
    maps: n.maps,
    ...(n.given_map ? { givenMap: true } : {}),
    ...(n.given_posts ? { givenPosts: true } : {})
  });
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

/** Every Cyber and AI Lab topic (content/cyber, content/ai): whether it's published. */
function quizTopics(): Record<QuizTool, Map<string, { published: boolean }>> {
  const out: Record<QuizTool, Map<string, { published: boolean }>> = {
    cyber: new Map(),
    ai: new Map(),
    course: new Map()
  };
  for (const [path, md] of Object.entries(topicFiles)) {
    const parts = path.split('/');
    const tool = (parts.at(-3) === 'modules' ? 'course' : parts.at(-3)) as QuizTool;
    const id = parts.at(-2) ?? '';
    const status = /^status:\s*(\w+)/m.exec(md)?.[1];
    out[tool]?.set(id, { published: status === 'published' });
  }
  return out;
}

interface CourseFacts {
  id: string;
  status: string;
  modules: string[];
}

/** The courses that list a module, by id (content/courses/<id>/course.json). */
function coursesListing(module: string): CourseFacts[] {
  return Object.values(courseFiles)
    .map((raw) => raw as Partial<CourseFacts>)
    .filter((c): c is CourseFacts => typeof c.id === 'string' && Array.isArray(c.modules))
    .filter((c) => c.modules.includes(module))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** The course a course Nugget's module is read in on this site: the first one shown. */
export function moduleCourse(module: string): string | null {
  return coursesListing(module).find((c) => c.status === 'published' || showDrafts)?.id ?? null;
}

/** Every question teachers are marked on: module checks and final-check banks (NG-i3). */
function markedQuestions(): Set<string> {
  const out = new Set<string>();
  for (const [path, md] of Object.entries(topicFiles)) {
    if (!path.includes('/courses/modules/')) continue;
    for (const match of md.matchAll(/^\s*-\s*q:\s*(.+)$/gm)) out.add(sameQuestion(match[1] ?? ''));
  }
  for (const bank of Object.values(bankFiles))
    if (Array.isArray(bank))
      for (const q of bank as { q?: unknown }[])
        if (typeof q.q === 'string') out.add(sameQuestion(q.q));
  return out;
}

let quizLoaded: QuizNugget[] | undefined;

/** The Cyber, AI Lab and course quiz Nuggets visible in this build (NG-i2b), checked by getNuggets. */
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

/**
 * The Nuggets this week's Nugget is picked from on the phone (NG-16): every Nugget in the build,
 * any but the teachers' own. /nuggets/ shows the pick; /nuggets/wall/ asks for its Fastest this
 * week board (NG-e3b1), so both pages use this one list.
 */
export function weeklyNuggetIds(): string[] {
  return [...getNuggets(), ...getLabNuggets(), ...getMachineNuggets(), ...getQuizNuggets()]
    .filter((n) => n.band !== 'teachers')
    .map((n) => n.id);
}
