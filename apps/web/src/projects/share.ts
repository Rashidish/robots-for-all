// The share screens of the community project library (project library spec §3, PL-1, PL-2, PL-9,
// PL-a3): what the form sends, the checks it makes before sending, and the words for a status or
// a reason. The database and the AI judge check everything again; these only help the maker.

export type Status =
  | 'awaiting_parent'
  | 'judging'
  | 'changes_requested'
  | 'declined'
  | 'published'
  | 'removed'
  | 'withdrawn';

export interface Mine {
  id: string;
  title: string;
  status: Status;
  version: number;
  reasons: string[];
  shared_at: string;
  published_at: string | null;
  appeal_used: boolean;
}

export interface HandInChoice {
  id: string;
  lesson: string;
  handed_in_at: string;
  photos: { id: string; description: string | null; shot: string | null }[];
  code_item: string | null;
  /** The hand-in's lab circuit (electronics lab EL-i3a), when it has one. */
  circuit_item?: string | null;
}

export interface Step {
  body: string;
  photo_item: string | null;
}

export interface Draft {
  title: string;
  description: string;
  difficulty: number;
  phase: number;
  grades: number[];
  parts: { part: string; qty: number }[];
  safety_notes: string[];
  adult_help: boolean;
  photo_items: string[];
  code_item: string | null;
  circuit_item: string | null;
  steps: Step[];
  credit_name: string;
  show_org: boolean;
}

export const MAX_STEPS = 12;
export const MAX_PHOTOS = 6;
export const MAX_NOTES = 5;
/** Longest words the database keeps. */
export const LIMITS = { title: 60, description: 400, step: 280, note: 200 };

export const emptyDraft = (): Draft => ({
  title: '',
  description: '',
  difficulty: 1,
  phase: 1,
  grades: [],
  parts: [],
  safety_notes: [''],
  adult_help: false,
  photo_items: [],
  code_item: null,
  circuit_item: null,
  steps: [{ body: '', photo_item: null }],
  credit_name: '',
  show_org: false
});

/** A new project id, made on the phone so sending it twice is harmless (ADR-0014). */
export function newProjectId(
  random: (a: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (a) => crypto.getRandomValues(a)
): string {
  return [...random(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** What is missing before a share can be sent, as label keys; empty when it is ready. */
export function problems(d: Draft, learner: boolean, licence: boolean): string[] {
  const out: string[] = [];
  const len = (s: string) => s.trim().length;
  if (len(d.title) < 3 || len(d.title) > 60) out.push('project_need_title');
  if (len(d.description) < 10 || len(d.description) > 400) out.push('project_need_description');
  if (d.grades.length === 0) out.push('project_need_grades');
  if (d.parts.length === 0) out.push('project_need_parts');
  if (!d.safety_notes.some((n) => len(n) >= 3)) out.push('project_need_safety');
  const steps = d.steps.filter((s) => len(s.body) > 0);
  if (steps.length === 0 || steps.length > MAX_STEPS || steps.some((s) => len(s.body) < 3))
    out.push('project_need_steps');
  if (learner && d.photo_items.length === 0) out.push('project_need_photo');
  if (!learner && len(d.credit_name) < 2) out.push('project_need_credit');
  if (!licence) out.push('project_need_licence');
  return out;
}

/** The project as library_share takes it: tidy words, empty lines left out. */
export function payload(d: Draft, learner: boolean): Record<string, unknown> {
  const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
  return {
    title: tidy(d.title),
    description: d.description.trim(),
    difficulty: d.difficulty,
    phase: d.phase,
    grades: [...d.grades].sort((a, b) => a - b),
    parts: d.parts.filter((p) => p.qty >= 1),
    safety_notes: d.safety_notes.map(tidy).filter((n) => n.length > 0),
    adult_help: d.adult_help,
    photo_items: learner ? d.photo_items : [],
    code_item: learner ? d.code_item : null,
    circuit_item: learner ? d.circuit_item : null,
    steps: d.steps
      .map((s) => ({ body: tidy(s.body), photo_item: learner ? s.photo_item : null }))
      .filter((s) => s.body.length > 0),
    show_org: d.show_org,
    ...(learner ? {} : { credit_name: tidy(d.credit_name) })
  };
}

/** A saved project back into the form, to change it and share again. */
export function draftFrom(p: Record<string, unknown>): Draft {
  const d = emptyDraft();
  const strings = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  const steps = Array.isArray(p['steps']) ? (p['steps'] as Step[]) : [];
  return {
    ...d,
    title: String(p['title'] ?? ''),
    description: String(p['description'] ?? ''),
    difficulty: Number(p['difficulty'] ?? 1),
    phase: Number(p['phase'] ?? 1),
    grades: Array.isArray(p['grades']) ? (p['grades'] as number[]) : [],
    parts: Array.isArray(p['parts']) ? (p['parts'] as Draft['parts']) : [],
    safety_notes: strings(p['safety_notes']).length ? strings(p['safety_notes']) : [''],
    adult_help: p['adult_help'] === true,
    photo_items: strings(p['photo_items']),
    code_item: typeof p['code_item'] === 'string' ? p['code_item'] : null,
    circuit_item: typeof p['circuit_item'] === 'string' ? p['circuit_item'] : null,
    steps: steps.length ? steps : d.steps,
    credit_name: String(p['credit_name'] ?? ''),
    show_org: p['show_org'] === true
  };
}

/** The reasons the database and the judge give, each with words a child understands. */
export const REASONS = [
  'parent',
  'photo_unchecked',
  'program',
  'circuit',
  'name',
  'unsafe_part',
  'file_rules',
  'low_confidence',
  'low_quality',
  'person',
  'face',
  'location',
  'unsafe_design',
  'adult_help',
  'copied',
  'unkind',
  'reported',
  'moderator'
] as const;

/** The label key for a reason; an unknown one gets the general words. */
export function reasonKey(code: string): string {
  return (REASONS as readonly string[]).includes(code)
    ? `project_reason_${code}`
    : 'project_reason_other';
}

export type Hint = 'look here' | 'your turn' | 'help' | 'review';

/**
 * The picture hint for a reason, an icon from the brand set: Look here for a photo to change,
 * Your turn for words to change, Help for safety, Review for anything else.
 */
export function reasonHint(code: string): Hint {
  if (['photo_unchecked', 'person', 'face', 'file_rules'].includes(code)) return 'look here';
  if (['name', 'location', 'low_quality', 'unkind', 'copied', 'program', 'circuit'].includes(code))
    return 'your turn';
  if (['unsafe_part', 'unsafe_design', 'adult_help'].includes(code)) return 'help';
  return 'review';
}

/** What a maker may do with a project now. */
export function actions(p: Mine): { change: boolean; appeal: boolean; withdraw: boolean } {
  const fixable = p.status === 'changes_requested' || p.status === 'awaiting_parent';
  const appealable =
    (p.status === 'changes_requested' || p.status === 'declined') &&
    !p.appeal_used &&
    !p.reasons.includes('parent') &&
    !p.reasons.includes('reported');
  return { change: fixable, appeal: appealable, withdraw: p.status !== 'withdrawn' };
}
