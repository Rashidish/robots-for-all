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

/**
 * A translation's words as plain fields (foundations FO-c4b, FO-15): the same lists as the
 * English lesson, one a line; parts as "item | substitute" without quantities (a fact).
 */
export interface TranslationForm {
  title: string;
  history: string;
  outcomes: string;
  /** Comma-separated words. */
  concepts: string;
  parts: string;
  safety: string;
  assessment: string;
  homeQuestion: string;
}

const textList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : '')) : [];

/** The form from saved words (an empty form for a new translation). */
export function translationFormFrom(words: Record<string, unknown> = {}): TranslationForm {
  const parts = Array.isArray(words['parts'])
    ? (words['parts'] as { item?: string; substitute?: string }[])
    : [];
  return {
    title: typeof words['title'] === 'string' ? words['title'] : '',
    history: typeof words['history'] === 'string' ? words['history'] : '',
    outcomes: textList(words['outcomes']).join('\n'),
    concepts: textList(words['concepts']).join(', '),
    parts: parts
      .map((p) => (p.substitute ? `${p.item ?? ''} | ${p.substitute}` : (p.item ?? '')))
      .join('\n'),
    safety: textList(words['safety_notes']).join('\n'),
    assessment: textList(words['assessment']).join('\n'),
    homeQuestion: typeof words['home_question'] === 'string' ? words['home_question'] : ''
  };
}

/** The form as a translation's words (only what is filled in), for the lesson store. */
export function wordsFrom(f: TranslationForm): Record<string, unknown> {
  const words: Record<string, unknown> = { title: f.title.trim() };
  if (f.history.trim()) words['history'] = f.history.trim();
  const add = (key: string, value: unknown[]) => {
    if (value.length) words[key] = value;
  };
  add('outcomes', lines(f.outcomes));
  add('concepts', list(f.concepts));
  add(
    'parts',
    lines(f.parts).map((l) => {
      const [item = '', substitute = ''] = l.split('|').map((s) => s.trim());
      return substitute ? { item, substitute } : { item };
    })
  );
  add('safety_notes', lines(f.safety));
  add('assessment', lines(f.assessment));
  if (f.homeQuestion.trim()) words['home_question'] = f.homeQuestion.trim();
  return words;
}

/** The English lesson's words, for the translator to see beside each field. */
export function englishWords(front: Record<string, unknown>): TranslationForm {
  const parts = Array.isArray(front['parts'])
    ? (front['parts'] as { item?: string; substitute?: string }[])
    : [];
  return translationFormFrom({
    ...front,
    parts: parts.map((p) => ({ item: p.item, substitute: p.substitute })),
    safety_notes: (front['safety'] as { notes?: unknown } | undefined)?.notes
  });
}
