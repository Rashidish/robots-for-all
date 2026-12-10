// Content → Lessons → CAPS codes (caps-reference spec §4, CR-5): the code picker. It offers only
// the reference codes that fit the lesson's grades, and changes only the lesson's `caps` line, so
// the pull request is easy to review. AI suggestions (§4) come in the next part.
import {
  capsCodeProblems,
  gradeName,
  type CapsPhase
} from '../../../../packages/settings/src/caps';
import { CAPS_PHASES } from '../../../../packages/settings/src/caps-data';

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
 * The lesson text with its `caps` line set to these codes (in reference order). A lesson without
 * a `caps` line gets one just before `status:`. Nothing else in the file changes.
 */
export function withCaps(text: string, codes: readonly string[], order: readonly string[]): string {
  const m = FRONT.exec(text);
  if (!m) throw new Error('lesson has no front matter');
  const front = m[1] ?? '';
  const sorted = [...new Set(codes)].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const line = `caps: [${sorted.join(', ')}]`;
  let next: string;
  if (/^caps:.*$/m.test(front)) {
    if (!/^caps:[ \t]*\[.*\][ \t]*$/m.test(front))
      throw new Error('the caps line is not written as a list like [C.1, R.5]');
    next = front.replace(/^caps:.*$/m, line);
  } else if (/^status:/m.test(front)) {
    next = front.replace(/^status:/m, `${line}\nstatus:`);
  } else throw new Error('lesson front matter has no status line');
  return text.replace(m[0], `---\n${next}\n---\n`);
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
