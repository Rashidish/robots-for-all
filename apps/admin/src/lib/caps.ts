// Content → Lessons → CAPS codes (caps-reference spec §4, CR-5): the code picker. It offers only
// the reference codes that fit the lesson's grades, and changes only the lesson's `caps` lines
// (`caps`, and `caps_suggested_by: ai` when a chosen code came from an AI suggestion), so the pull
// request is easy to review. Suggestions are asked for here and answered by the helper service.
import {
  capsCodeProblems,
  gradeName,
  type CapsPhase
} from '../../../../packages/settings/src/caps';
import { CAPS_PHASES } from '../../../../packages/settings/src/caps-data';
import type { LessonSummary } from './lessons';
import type { CapsLessonRef } from '../../../../packages/settings/src/caps-page';

export interface CapsChoice {
  code: string;
  phase: string;
  area: string;
  /** What the code covers in the lesson's grades (the per-grade summary where CAPS has one). */
  summary: string;
  /** The lesson's grades the code is taught in, as written on the page ("R, 1"). */
  grades: string;
}

const AREA_ORDER = ['coding', 'robotics', 'digital', 'internet', 'applications', 'pat'];
export const AREA_LABELS: Record<string, string> = {
  coding: 'Coding',
  robotics: 'Robotics',
  digital: 'Digital concepts',
  internet: 'Internet and e-communication (draft)',
  applications: 'Application skills (draft)',
  pat: 'Practical assessment task (draft)'
};
export const PHASE_LABELS: Record<string, string> = {
  foundation: 'Foundation Phase (Grades R–3)',
  intermediate: 'Intermediate Phase (Grades 4–6, 2021 draft)',
  senior: 'Senior Phase (Grades 7–9)'
};

/** The reference codes a lesson for these grades may carry, by phase and then area. */
export function choicesFor(
  grades: readonly number[],
  phases: readonly CapsPhase[] = CAPS_PHASES
): CapsChoice[] {
  const out: CapsChoice[] = [];
  for (const phase of phases) {
    const mine = grades.filter((g) => phase.grades.includes(g));
    if (!mine.length) continue;
    const codes = [...phase.codes].sort(
      (a, b) => AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area)
    );
    for (const c of codes) {
      if (capsCodeProblems([phase], [c.code], mine).length) continue;
      const taught = mine.filter((g) => c.grades.includes(g));
      const first = taught[0];
      out.push({
        code: c.code,
        phase: phase.phase,
        area: c.area,
        summary: (first !== undefined ? c.by_grade?.[String(first)] : undefined) ?? c.summary,
        grades: taught.map(gradeName).join(', ')
      });
    }
  }
  return out;
}

const FRONT = /^---\n([\s\S]*?)\n---\n/;

/** The lesson's `caps` codes as written (flow style, `caps: [C.1, R.5]`). */
export function capsOf(text: string): string[] {
  const front = FRONT.exec(text)?.[1] ?? '';
  const m = /^caps:[ \t]*\[(.*)\][ \t]*$/m.exec(front);
  if (!m) return [];
  return (m[1] ?? '')
    .split(',')
    .map((s) => s.trim().replace(/^(['"])(.*)\1$/, '$2'))
    .filter(Boolean);
}

/**
 * The lesson text with its `caps` line set to these codes (in reference order), and
 * `caps_suggested_by: ai` just after it when any of them came from an AI suggestion (removed
 * otherwise). A lesson without a `caps` line gets one just before `status:`. Nothing else changes.
 */
export function withCaps(
  text: string,
  codes: readonly string[],
  order: readonly string[],
  byAi = false
): string {
  const m = FRONT.exec(text);
  if (!m) throw new Error('lesson has no front matter');
  let front = (m[1] ?? '').replace(/^caps_suggested_by:.*\n?/m, '');
  const sorted = [...new Set(codes)].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const line = `caps: [${sorted.join(', ')}]${byAi && sorted.length ? '\ncaps_suggested_by: ai' : ''}`;
  if (/^caps:.*$/m.test(front)) {
    if (!/^caps:[ \t]*\[.*\][ \t]*$/m.test(front))
      throw new Error('the caps line is not written as a list like [C.1, R.5]');
    front = front.replace(/^caps:.*$/m, line);
  } else if (/^status:/m.test(front)) {
    front = front.replace(/^status:/m, `${line}\nstatus:`);
  } else throw new Error('lesson front matter has no status line');
  return text.replace(m[0], `---\n${front}\n---\n`);
}

/** The most of a lesson's words sent for suggestions (the database takes up to 20 000). */
export const WORDS_MAX = 12_000;

/**
 * The words the AI reads to suggest codes: the title, outcomes and concepts, then the body.
 * Lessons hold no learner data; the helper strips anything that looks personal all the same.
 */
export function lessonWords(text: string): string {
  const m = FRONT.exec(text);
  const front = m?.[1] ?? '';
  const title = /^title:[ \t]*(.*)$/m.exec(front)?.[1]?.replace(/^(['"])(.*)\1$/, '$2') ?? '';
  const list = (key: string) => {
    const block = new RegExp(`^${key}:[ \\t]*\\n((?:[ \\t]+-.*\\n?)+)`, 'm').exec(front)?.[1];
    if (block)
      return block
        .split('\n')
        .map((l) => l.replace(/^[ \t]+-[ \t]*/, '').replace(/^(['"])(.*)\1$/, '$2'))
        .filter(Boolean);
    const flow = new RegExp(`^${key}:[ \\t]*\\[(.*)\\][ \\t]*$`, 'm').exec(front)?.[1];
    return flow ? flow.split(',').map((x) => x.trim()) : [];
  };
  const body = m ? text.slice(m[0].length) : text;
  return [
    title,
    `Outcomes: ${list('outcomes').join('; ')}`,
    `Concepts: ${list('concepts').join(', ')}`,
    body.trim()
  ]
    .join('\n')
    .slice(0, WORDS_MAX);
}

/** A suggestion as the database keeps it. */
export interface Suggestion {
  id: string;
  lesson_id: string;
  status: 'waiting' | 'taken' | 'done' | 'failed';
  codes: { code: string; reason: string }[] | null;
  created_at: string;
  batch: string | null;
}

/** Whether any chosen code came from the AI's suggestion (then `caps_suggested_by: ai`). */
export function fromAi(picked: readonly string[], suggestion: Suggestion | null): boolean {
  const ai = new Set((suggestion?.status === 'done' ? suggestion.codes : null)?.map((c) => c.code));
  return picked.some((c) => ai.has(c));
}

/** Codes the editor sent that aren't offered for the lesson's grades (never saved). */
export function notOffered(codes: readonly string[], choices: readonly CapsChoice[]): string[] {
  const offered = new Set(choices.map((c) => c.code));
  return codes.filter((c) => !offered.has(c));
}

/** The branch for one lesson's CAPS change: admin/caps-<id>-<YYYYMMDD-HHMMSS>. */
export function capsBranch(id: string, now: Date): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  return `admin/caps-${id}-${stamp}`;
}

/**
 * The lessons as the CAPS page needs them (Lessons → CAPS page preview, owner 2026-12-17): the
 * public /caps/ page is switched off, so reviewers read the same page here, behind Access. Every
 * lesson is listed whatever its status, with the status so the reviewer can see drafts.
 */
export function capsPreviewLessons(
  lessons: readonly { summary: LessonSummary; text: string }[]
): (CapsLessonRef & { status: LessonSummary['status'] })[] {
  return lessons
    .map(({ summary, text }) => ({
      id: summary.id,
      title: summary.title,
      grades: summary.grades,
      caps: capsOf(text),
      status: summary.status
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
