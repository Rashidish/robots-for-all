// A formal task's form (assessment spec §5.3, FR-T1, FR-T7; ASM-4b1): what the teacher fills in
// for one slot of an approved programme. The checks mirror the database's (save_task, migration
// 0081), so the form says what is missing before anything is sent.

export type Need = 'required' | 'optional' | 'off';

/** A rubric from the library (/assessment-packs.json), with its title in each site language. */
export interface RubricChoice {
  id: string;
  kind: 'rubric' | 'checklist';
  grades: number[];
  titles: Record<string, string>;
}

export interface TaskForm {
  title: string;
  /** CAPS codes typed with commas, e.g. "C.2, R.5". */
  codes: string;
  topic: string;
  /** Marks out of; '' when a rubric or checklist is used instead. */
  marks: string;
  duration: string;
  brief: string;
  memo: string;
  rubric: string;
  lesson: string;
  language: string;
  resources: string;
  code: Need;
  photosMin: number;
  /** 0: no photos. */
  photosMax: number;
  notes: Need;
  answerSheet: 'optional' | 'off';
}

/** A saved task, as programme_tasks returns it. */
export interface TaskRow {
  id: string;
  slot_id: string;
  version: number;
  status: 'draft' | 'submitted' | 'approved';
  title: string;
  caps_codes: string[];
  topic: string;
  marks: number | null;
  duration_minutes: number;
  brief: string;
  memo: string | null;
  rubric_id: string | null;
  lesson_id: string | null;
  evidence: {
    code: Need;
    photos: { min: number; max: number } | null;
    notes: Need;
    answer_sheet: 'optional' | 'off';
  };
  resources: string | null;
  language: string;
  return_note: string | null;
  saved_by_code: string | null;
  submitted_at: string | null;
  approved_by_code: string | null;
  approved_at: string | null;
  approved_versions: number;
  i_saved: boolean;
  /** When learners can first see the brief (ASM-4b2, FR-T4); null until published. */
  brief_published_at?: string | null;
}

export const emptyTask = (title: string, language: string): TaskForm => ({
  title,
  codes: '',
  topic: '',
  marks: '',
  duration: '60',
  brief: '',
  memo: '',
  rubric: '',
  lesson: '',
  language,
  resources: '',
  code: 'off',
  photosMin: 0,
  photosMax: 0,
  notes: 'off',
  answerSheet: 'off'
});

export const formFrom = (r: TaskRow): TaskForm => ({
  title: r.title,
  codes: r.caps_codes.join(', '),
  topic: r.topic,
  marks: r.marks === null ? '' : String(r.marks),
  duration: String(r.duration_minutes),
  brief: r.brief,
  memo: r.memo ?? '',
  rubric: r.rubric_id ?? '',
  lesson: r.lesson_id ?? '',
  language: r.language,
  resources: r.resources ?? '',
  code: r.evidence.code,
  photosMin: r.evidence.photos?.min ?? 0,
  photosMax: r.evidence.photos?.max ?? 0,
  notes: r.evidence.notes,
  answerSheet: r.evidence.answer_sheet
});

const CODE = /^[CRD]\.\d{1,2}$/;
export const parseCodes = (s: string): string[] =>
  s
    .split(/[\s,;]+/)
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);

/** The fields still wrong, as label keys (empty: ready to save). */
export function problems(f: TaskForm): string[] {
  const out: string[] = [];
  const len = (s: string, a: number, b: number) => s.trim().length >= a && s.trim().length <= b;
  if (!len(f.title, 3, 120)) out.push('task_title');
  if (!len(f.topic, 3, 120)) out.push('task_topic');
  const codes = parseCodes(f.codes);
  if (codes.length > 12 || !codes.every((c) => CODE.test(c))) out.push('task_codes');
  const marks = f.marks.trim() === '' ? null : Number(f.marks);
  if (marks !== null && !(Number.isInteger(marks) && marks >= 1 && marks <= 300))
    out.push('task_marks');
  if (marks === null && !f.rubric) out.push('task_marks_or_rubric');
  const d = Number(f.duration);
  if (!(Number.isInteger(d) && d >= 5 && d <= 600)) out.push('task_duration');
  if (!len(f.brief, 20, 3000)) out.push('task_brief');
  if (f.memo.length > 6000) out.push('task_memo');
  if (f.lesson && !/^(p[1-3]|j)-[a-z]+-[0-9]{2}$/.test(f.lesson)) out.push('task_lesson');
  if (f.photosMax > 0 && f.photosMin > f.photosMax) out.push('task_photos');
  return out;
}

/** The arguments for save_task. */
export function toArgs(programme: string, slot: string, f: TaskForm) {
  return {
    p_programme: programme,
    p_slot: slot,
    p_title: f.title.trim(),
    p_codes: parseCodes(f.codes),
    p_topic: f.topic.trim(),
    p_marks: f.marks.trim() === '' ? null : Number(f.marks),
    p_duration: Number(f.duration),
    p_brief: f.brief.trim(),
    p_memo: f.memo.trim() || null,
    p_rubric: f.rubric || null,
    p_lesson: f.lesson.trim() || null,
    p_evidence: {
      code: f.code,
      photos: f.photosMax > 0 ? { min: f.photosMin, max: f.photosMax } : null,
      notes: f.notes,
      answer_sheet: f.answerSheet
    },
    p_resources: f.resources.trim() || null,
    p_language: f.language
  };
}
