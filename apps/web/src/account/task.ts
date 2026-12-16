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
  /** Its words in each site language, to start a school's own rubric from (ASM-4b3). */
  words?: Record<string, { title: string; criteria: Criterion[] }>;
}

/** A criterion: its name and, for a rubric, 4 level descriptions (lowest first). */
export interface Criterion {
  name: string;
  levels: string[];
}

/** One of the school's own rubrics or checklists (ASM-4b3, migration 0083). */
export interface SchoolRubric {
  id: string;
  kind: 'rubric' | 'checklist';
  title: string;
  based_on: string | null;
  criteria: Criterion[];
  language: string;
  saved_by_code?: string | null;
  saved_at?: string;
  /** A submitted or approved task uses it: copy it to change it. */
  locked: boolean;
}

/** A task form's rubric value for a school rubric (library rubrics use their id). */
export const SCHOOL = 'school:';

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
  /** A short video (SUB-6b2c): none, or one clip with sound allowed or locked off. */
  video: 'none' | 'sound' | 'silent';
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
    video?: { sound: 'on' | 'off' };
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
  /** The school's own rubric, if the task uses one (ASM-4b3). */
  school_rubric_id?: string | null;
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
  video: 'none',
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
  rubric: r.school_rubric_id ? `${SCHOOL}${r.school_rubric_id}` : (r.rubric_id ?? ''),
  lesson: r.lesson_id ?? '',
  language: r.language,
  resources: r.resources ?? '',
  code: r.evidence.code,
  photosMin: r.evidence.photos?.min ?? 0,
  photosMax: r.evidence.photos?.max ?? 0,
  video: !r.evidence.video ? 'none' : r.evidence.video.sound === 'off' ? 'silent' : 'sound',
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
    p_rubric: f.rubric && !f.rubric.startsWith(SCHOOL) ? f.rubric : null,
    p_lesson: f.lesson.trim() || null,
    p_evidence: {
      code: f.code,
      photos: f.photosMax > 0 ? { min: f.photosMin, max: f.photosMax } : null,
      // No key at all when the task doesn't ask for a video (the database reads the key).
      ...(f.video === 'none' ? {} : { video: { sound: f.video === 'silent' ? 'off' : 'on' } }),
      notes: f.notes,
      answer_sheet: f.answerSheet
    },
    p_resources: f.resources.trim() || null,
    p_language: f.language,
    p_school_rubric: f.rubric.startsWith(SCHOOL) ? f.rubric.slice(SCHOOL.length) : null
  };
}

/** A new school rubric started from a library one, in the given language (FR-T2). */
export function fromLibrary(
  choice: RubricChoice,
  lang: string
): Omit<SchoolRubric, 'id' | 'locked'> {
  const w = choice.words?.[lang] ?? choice.words?.['en'];
  return {
    kind: choice.kind,
    title: w?.title ?? choice.titles[lang] ?? choice.id,
    based_on: choice.id,
    criteria: (w?.criteria ?? []).map((c) => ({ name: c.name, levels: [...c.levels] })),
    language: lang
  };
}

/** A blank criterion of the right shape for the kind. */
export const blankCriterion = (kind: 'rubric' | 'checklist'): Criterion => ({
  name: '',
  levels: kind === 'rubric' ? ['', '', '', ''] : []
});

/** What is wrong with a school rubric, as label keys (mirrors school_rubric_ok). */
export function rubricProblems(r: { title: string; criteria: Criterion[] }): string[] {
  const out: string[] = [];
  const len = (s: string, a: number, b: number) => s.trim().length >= a && s.trim().length <= b;
  if (!len(r.title, 3, 120)) out.push('task_rubric_problem_title');
  if (r.criteria.length < 2 || r.criteria.length > 8) out.push('task_rubric_problem_count');
  if (!r.criteria.every((c) => len(c.name, 2, 200) && c.levels.every((l) => len(l, 2, 300))))
    out.push('task_rubric_problem_words');
  return out;
}
