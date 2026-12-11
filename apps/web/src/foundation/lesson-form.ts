// The Foundation console's lesson editor (foundations FO-c2): plain fields a content editor fills
// in, turned into our lesson format's front matter (CLAUDE.md §6) for the lesson store, and back.
// The lesson store runs the real checks; these only shape the words into the format.
import { JUNIOR_PHASE, stepsFor } from '../lessons/steps';

export interface LessonForm {
  title: string;
  phase: number;
  /** "4, 5", with R for Grade R. */
  grades: string;
  mechanism: string;
  history: string;
  duration: number;
  cost: number;
  /** One part a line: "2 x cardboard A4 | cereal-box card" (quantity, item, a substitute). */
  parts: string;
  /** One a line. */
  outcomes: string;
  /** Comma-separated words. */
  concepts: string;
  adultHelp: boolean;
  /** One a line. */
  safety: string;
  /** One a line, each starting "I can ". */
  assessment: string;
  homeQuestion: string;
  /** Comma-separated ids and codes. */
  caps: string;
  machines: string;
  electronics: string;
  prerequisites: string;
  next: string;
}

export const emptyForm = (): LessonForm => ({
  title: '',
  phase: 1,
  grades: '',
  mechanism: '',
  history: '',
  duration: 45,
  cost: 0,
  parts: '',
  outcomes: '',
  concepts: '',
  adultHelp: false,
  safety: '',
  assessment: '',
  homeQuestion: '',
  caps: '',
  machines: '',
  electronics: '',
  prerequisites: '',
  next: ''
});

const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
const list = (s: string) =>
  s
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean);

/** "R, 1" → [0, 1]; anything not a grade is kept as it is, for the lesson store to point out. */
const grade = (g: string): number | string =>
  /^r$/i.test(g) ? 0 : /^\d{1,2}$/.test(g) ? Number(g) : g;

/** "2 x cardboard A4 | cereal-box card" → { qty: 2, item: 'cardboard A4', substitute: … }. */
export function partFrom(line: string): { item: string; qty: number; substitute?: string } {
  const [main = '', substitute = ''] = line.split('|').map((s) => s.trim());
  const m = /^(\d+)\s*[x×]?\s+(.+)$/i.exec(main);
  const part = m ? { item: (m[2] ?? '').trim(), qty: Number(m[1]) } : { item: main, qty: 1 };
  return substitute ? { ...part, substitute } : part;
}

/** The form as our lesson front matter (only what is filled in). */
export function frontFrom(f: LessonForm): Record<string, unknown> {
  const front: Record<string, unknown> = {
    title: f.title.trim(),
    phase: f.phase,
    grades: list(f.grades).map(grade),
    mechanism: f.mechanism.trim(),
    history: f.history.trim(),
    duration_minutes: f.duration,
    cost_estimate_zar: f.cost,
    parts: lines(f.parts).map(partFrom),
    outcomes: lines(f.outcomes),
    concepts: list(f.concepts),
    safety: { adult_help: f.adultHelp, notes: lines(f.safety) },
    assessment: lines(f.assessment),
    caps: list(f.caps),
    machines: list(f.machines),
    electronics: list(f.electronics),
    prerequisites: list(f.prerequisites),
    next: f.next.trim() || null
  };
  if (f.homeQuestion.trim()) front['home_question'] = f.homeQuestion.trim();
  return front;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strs = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

/** A stored lesson's front matter back into the form, for editing. */
export function formFrom(front: Record<string, unknown>): LessonForm {
  const safety = (front['safety'] ?? {}) as { adult_help?: unknown; notes?: unknown };
  const parts = Array.isArray(front['parts'])
    ? (front['parts'] as { item?: unknown; qty?: unknown; substitute?: unknown }[]).map(
        (p) =>
          `${String(p.qty ?? 1)} x ${str(p.item)}${p.substitute ? ` | ${str(p.substitute)}` : ''}`
      )
    : [];
  return {
    title: str(front['title']),
    phase: typeof front['phase'] === 'number' ? front['phase'] : 1,
    grades: strs(front['grades'])
      .map((g) => (g === '0' ? 'R' : g))
      .join(', '),
    mechanism: str(front['mechanism']),
    history: str(front['history']),
    duration: typeof front['duration_minutes'] === 'number' ? front['duration_minutes'] : 45,
    cost: typeof front['cost_estimate_zar'] === 'number' ? front['cost_estimate_zar'] : 0,
    parts: parts.join('\n'),
    outcomes: strs(front['outcomes']).join('\n'),
    concepts: strs(front['concepts']).join(', '),
    adultHelp: safety.adult_help === true,
    safety: strs(safety.notes).join('\n'),
    assessment: strs(front['assessment']).join('\n'),
    homeQuestion: str(front['home_question']),
    caps: strs(front['caps']).join(', '),
    machines: strs(front['machines']).join(', '),
    electronics: strs(front['electronics']).join(', '),
    prerequisites: strs(front['prerequisites']).join(', '),
    next: str(front['next'])
  };
}

/** A new lesson's text: the steps of its phase as ## headings, to write under. */
export const bodyTemplate = (phase: number): string =>
  stepsFor(phase)
    .map((s) => `## ${s}\n\n`)
    .join('');

/** Junior lessons (Grades R–2) are phase 0. */
export const isJunior = (phase: number) => phase === JUNIOR_PHASE;
