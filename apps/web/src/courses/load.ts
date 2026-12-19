// Loads teacher courses (teacher PD spec §6, TPD-1): every course.json and questions.json under
// content/courses, and the module collection, checked together. Any problem fails the build.
import { getCollection, type CollectionEntry } from 'astro:content';
import { showDrafts } from '../lessons/load';
import {
  bankSchema,
  courseProblems,
  courseSchema,
  type Course,
  type CourseModule,
  moduleBodyProblems,
  type Question
} from './schema';

export type ModuleEntry = CollectionEntry<'courseModules'>;

const courseFiles = import.meta.glob<{ default: unknown }>(
  '../../../../content/courses/*/course.json',
  {
    eager: true
  }
);
const bankFiles = import.meta.glob<{ default: unknown }>(
  '../../../../content/courses/*/questions.json',
  { eager: true }
);

const folder = (path: string) => path.split('/').at(-2) ?? '';

export interface LoadedCourse {
  course: Course;
  modules: ModuleEntry[];
  bank: Question[];
  /** The modules' notional minutes added up (PD-6). */
  minutes: number;
}

let cached: LoadedCourse[] | null = null;

/** Visible courses (published, or drafts on the drafts preview) with their modules and bank. */
/** The AI and robotics course, which AI lessons and the AI Lab point teachers to (AI-24). */
export const AI_COURSE = 'ai-robotics';

export async function getCourses(): Promise<LoadedCourse[]> {
  if (cached) return cached;
  const entries = await getCollection('courseModules');
  const problems: string[] = [];
  const byId = new Map<string, ModuleEntry>();
  for (const e of entries) {
    if (e.data.id !== e.id)
      problems.push(`module ${e.id}: front matter id "${e.data.id}" must match the folder name`);
    for (const p of moduleBodyProblems(e.body ?? '')) problems.push(`module ${e.id}: ${p}`);
    byId.set(e.id, e);
  }
  const out: LoadedCourse[] = [];
  for (const [path, file] of Object.entries(courseFiles)) {
    const id = folder(path);
    const parsed = courseSchema.safeParse(file.default);
    if (!parsed.success) {
      problems.push(
        `course ${id}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`
      );
      continue;
    }
    const course = parsed.data;
    if (course.id !== id)
      problems.push(`course ${id}: id "${course.id}" must match the folder name`);
    const bankFile = Object.entries(bankFiles).find(([p]) => folder(p) === id)?.[1];
    const bank = bankSchema.safeParse(bankFile?.default);
    if (!bank.success) {
      problems.push(`course ${id}: questions.json is missing or not valid`);
      continue;
    }
    const data = new Map<string, CourseModule>([...byId].map(([k, v]) => [k, v.data]));
    problems.push(...courseProblems(course, data, bank.data));
    if (!(course.status === 'published' || showDrafts)) continue;
    const modules = course.modules
      .map((m) => byId.get(m))
      .filter((m): m is ModuleEntry => m !== undefined);
    out.push({
      course,
      modules,
      bank: bank.data,
      minutes: modules.reduce((n, m) => n + m.data.minutes, 0)
    });
  }
  if (problems.length > 0) throw new Error(`Course problems:\n- ${problems.join('\n- ')}`);
  cached = out.sort((a, b) => a.course.title.localeCompare(b.course.title));
  return cached;
}
