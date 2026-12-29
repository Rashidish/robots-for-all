// Allowances AL-c (docs/specs/allowances.md AL-9, AL-10): when the database refuses something
// past a school's or club's allowance (migrations 0538, 0539, 0563), the page says so in plain,
// translated words with Upgrade (admins) and Ask a sponsor (anyone on the staff). The database's
// refusals are fixed sentences (errcode 54000); this reads which allowance ran out and its value
// from them. allowance.test.ts checks each sentence is still in the migrations.

/** The allowances a request can name (migration 0566). */
export const ALLOWANCES = [
  'accounts.teachers_per_organisation',
  'accounts.grades_per_organisation',
  'accounts.teachers_per_grade',
  'accounts.classes_per_teacher',
  'accounts.learners_per_class',
  'accounts.learners_per_organisation',
  'allowance.grades'
] as const;
export type Allowance = (typeof ALLOWANCES)[number];

export interface Refusal {
  allowance: Allowance;
  /** The allowance's value (how many), when the refusal says it. */
  n: number | null;
  /** The grade that isn't included, for allowance.grades. */
  grade: string | null;
}

const UNITS: Record<string, Allowance> = {
  teacher: 'accounts.teachers_per_organisation',
  teachers: 'accounts.teachers_per_organisation',
  grade: 'accounts.grades_per_organisation',
  grades: 'accounts.grades_per_organisation',
  'teacher per grade': 'accounts.teachers_per_grade',
  'teachers per grade': 'accounts.teachers_per_grade',
  'class per teacher': 'accounts.classes_per_teacher',
  'classes per teacher': 'accounts.classes_per_teacher',
  learner: 'accounts.learners_per_organisation',
  learners: 'accounts.learners_per_organisation'
};

const ORGANISATION = /your school or club's allowance is (\d+) ([a-z ]+?): ask your admin/;
const CLASS_FULL = /this class is full: its allowance is (\d+) learners/;
const GRADE = /your school's allowance doesn't include grades (\S+?): ask your admin/;

/** Which allowance a database message refuses, or null for any other message. */
export function allowanceRefusal(message: string): Refusal | null {
  const org = ORGANISATION.exec(message);
  const allowance = org?.[2] ? UNITS[org[2]] : undefined;
  if (org && allowance) return { allowance, n: Number(org[1]), grade: null };
  const full = CLASS_FULL.exec(message);
  if (full) return { allowance: 'accounts.learners_per_class', n: Number(full[1]), grade: null };
  const grade = GRADE.exec(message);
  if (grade) return { allowance: 'allowance.grades', n: null, grade: grade[1] ?? null };
  return null;
}

/** The words for a refusal: its translation key (account_allowance_<id>) and the values. */
export function refusalWords(r: Refusal, t: (key: string) => string): string {
  const key = `account_allowance_${r.allowance.split('.')[1]}`;
  return t(key)
    .replace('{n}', String(r.n ?? ''))
    .replace('{grade}', r.grade ?? '');
}
