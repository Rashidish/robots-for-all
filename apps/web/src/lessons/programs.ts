// Starter programs for Phase 2 lessons (M3 spec FR-10): content/lessons/<id>/programs/<name>.rfa.json.
// They are checked at build time like an imported file, and passed to the editor inside the
// link (#open=...), so "Open in code editor" works offline and needs no extra download.
import { encodeChecks, type LessonCheck } from '../code/lesson-checks';
import { fromFile, type ProgramFile, toFile } from '../code/files';

const files = import.meta.glob<string>('../../../../content/lessons/*/programs/*.rfa.json', {
  eager: true,
  query: '?raw',
  import: 'default'
});

function source(lesson: string, name: string): string | undefined {
  const suffix = `/${lesson}/programs/${name}.rfa.json`;
  return Object.entries(files).find(([path]) => path.endsWith(suffix))?.[1];
}

export function findProgram(lesson: string, name: string): ProgramFile | undefined {
  const text = source(lesson, name);
  return text === undefined ? undefined : fromFile(text);
}

/**
 * The editor link that opens a lesson's starter program, and its robot world if it has one.
 * `programName` (from a lesson translation, translate-templates spec §2.6) opens it under that
 * name, so it shows in My programs in the learner's language; the blocks are the same.
 */
export function starterLink(
  lesson: string,
  name: string,
  world?: string | null,
  programName?: string,
  /** Set when the lesson asks for code to be handed in (submissions §3.1, SUB-1b). */
  handInLesson?: string,
  /** The Python pathway stage (python-pathway PY-2): sets the editor's mode. */
  stage?: number | null,
  /** The lesson's checks in the simulator (PY-5), ticked in the editor. */
  checks: LessonCheck[] = [],
  /** The Try it machine the program's motor turns in the editor (machines TI-16). */
  machine?: string | null
): string | undefined {
  const original = source(lesson, name);
  if (original === undefined) return undefined;
  const file = fromFile(original); // throws (failing the build) if the program isn't valid
  const text = programName
    ? toFile(programName.trim().slice(0, 60), file.program, file.python, file.second)
    : original;
  const bytes = new TextEncoder().encode(text);
  const base64 = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
  const open = base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  // &from= names the lesson, for the editor's mission strip and lesson filter (CE-3, CE-6).
  return `/code/#open=${open}&from=${lesson}${world ? `&world=${world}` : ''}${handInLesson ? `&lesson=${handInLesson}` : ''}${stage ? `&stage=${stage}` : ''}${checks.length ? `&checks=${encodeChecks(checks)}` : ''}${machine ? `&machine=${machine}` : ''}`;
}

/**
 * Whether a lesson's starter program opens in the editor (modules MOD-g4y): the Python pathway's
 * Write and Build stages (3 and 4) are a sub-switch; every other lesson always opens.
 */
export const stageOpens = (stage: number | null | undefined, writeBuildOn: boolean): boolean =>
  (stage ?? 0) < 3 || writeBuildOn;
