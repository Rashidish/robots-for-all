// Content → Courses (docs/specs/teacher-pd.md §7, TPD-5a): teacher courses and their modules are
// reviewed like Machines topics, each with its own checklist and no build test. Only the status
// lines ("status", "reviewed_by") change; approving publishes. A course is course.json; a module
// is written once in content/courses/modules/<id>/index.md and may be listed by several courses.
import type { ContentKind, Decision, Item, StatusChange } from './kinds';
import { onlyBadgeStatusChanged, withBadgeStatus } from './badges';
import { onlyStatusChanged, summarise, withStatus } from './lessons';

export interface Endorsement {
  points: number;
  from: string;
  to: string;
  reference?: string;
}

export interface CourseSummary extends Item {
  phase: string;
  hours: number;
  modules: string[];
  endorsement: Endorsement | null;
  aiGenerated: boolean;
  purpose: string;
  outcomes: string[];
  grades: number[];
  practice: string;
  final: { count: number; pass_percent: number } | null;
}

export interface CourseModuleSummary extends Item {
  minutes: number;
  aiGenerated: boolean;
  /** Professional Teaching Standards (1–10) and CAPS codes, for the SACE activity profile. */
  standards: number[];
  caps: string[];
  outcomes: string[];
}

export function summariseCourse(id: string, text: string): CourseSummary {
  const spec = JSON.parse(text) as Record<string, unknown>;
  const status = spec['status'];
  const reviewed = spec['reviewed_by'];
  const e = spec['endorsement'] as CourseSummary['endorsement'] | undefined;
  return {
    id,
    title: typeof spec['title'] === 'string' ? spec['title'] : id,
    status: status === 'in_review' || status === 'published' ? status : 'draft',
    reviewedBy: typeof reviewed === 'string' && reviewed.trim() ? reviewed : null,
    // "n/a": no build test, so the review screen never offers one.
    buildTestedBy: 'n/a',
    phase: typeof spec['phase'] === 'string' ? spec['phase'] : '',
    hours: typeof spec['hours'] === 'number' ? spec['hours'] : 0,
    modules: Array.isArray(spec['modules'])
      ? spec['modules'].filter((m): m is string => typeof m === 'string')
      : [],
    endorsement: e && typeof e === 'object' ? e : null,
    aiGenerated: spec['ai_generated'] === true,
    purpose: typeof spec['purpose'] === 'string' ? spec['purpose'] : '',
    outcomes: strings(spec['outcomes']),
    grades: Array.isArray(spec['grades'])
      ? spec['grades'].filter((g): g is number => typeof g === 'number')
      : [],
    practice: typeof spec['practice'] === 'string' ? spec['practice'] : '',
    final:
      spec['final'] && typeof spec['final'] === 'object'
        ? (spec['final'] as { count: number; pass_percent: number })
        : null
  };
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

const FRONT = /^---\n([\s\S]*?)\n---\n/;

export function summariseCourseModule(id: string, text: string): CourseModuleSummary {
  const base = summarise(id, text);
  const front = FRONT.exec(text)?.[1] ?? '';
  const minutes = Number(/^minutes:\s*(\d+)/m.exec(front)?.[1] ?? 0);
  const list = (key: string) =>
    (new RegExp(`^${key}:\\s*\\[(.*)\\]`, 'm').exec(front)?.[1] ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
  // Outcomes are a block list: "outcomes:" then "  - ..." lines.
  const block = /^outcomes:\n((?:[ \t]+- .*\n?)+)/m.exec(front)?.[1] ?? '';
  const outcomes = block
    .split('\n')
    .map((l) => l.replace(/^\s*- /, '').trim())
    .filter(Boolean)
    .map((l) => {
      try {
        return /^".*"$/.test(l) ? (JSON.parse(l) as string) : l;
      } catch {
        return l;
      }
    });
  return {
    id,
    title: base.title,
    status: base.status,
    reviewedBy: base.reviewedBy,
    buildTestedBy: 'n/a',
    minutes,
    aiGenerated: base.aiGenerated,
    standards: list('standards')
      .map(Number)
      .filter((n) => Number.isInteger(n)),
    caps: list('caps'),
    outcomes
  };
}

/** What a reviewer checks for a course (the database requires every tick to approve). */
export const COURSE_CHECKLIST: { key: string; label: string }[] = [
  { key: 'outcomes', label: 'The outcomes are clear, and the modules and final check cover them' },
  {
    key: 'standards',
    label: 'The Professional Teaching Standards mapping is right (SACE activity profile)'
  },
  { key: 'caps', label: 'CAPS accuracy: the codes, phases and grades are right' },
  {
    key: 'sources',
    label: 'Sources and copyright: sources.md lists every source; nothing is copied word for word'
  },
  {
    key: 'safety',
    label:
      'Safety: battery power only, no coin or button cells, no mains; no learner names or photos asked for'
  },
  { key: 'plain_language', label: 'Plain language a busy teacher can read on a phone' },
  {
    key: 'final_check',
    label: 'Final check bank: every question has one right answer and tests an outcome'
  },
  { key: 'practice', label: 'The practice task can be done in an ordinary classroom with no lab' },
  {
    key: 'modules',
    label: 'Every module it lists has been reviewed, and the hours add up'
  },
  { key: 'ai_read', label: 'I read every page (required for AI-drafted courses)' }
];

/** What a reviewer checks for a course module. */
export const COURSE_MODULE_CHECKLIST: { key: string; label: string }[] = [
  { key: 'outcomes', label: 'The outcomes are clear, and the sections teach them' },
  { key: 'standards', label: 'The Professional Teaching Standards numbers are right' },
  { key: 'caps', label: 'CAPS accuracy: the codes and levels are right' },
  {
    key: 'sources',
    label:
      'Sources and copyright: ideas are paraphrased and the source is in each course’s sources.md'
  },
  {
    key: 'safety',
    label:
      'Safety: battery power only, no coin or button cells, no mains; no learner names or photos asked for'
  },
  { key: 'plain_language', label: 'Plain language a busy teacher can read on a phone' },
  {
    key: 'checks',
    label: 'Checks: each question has one right answer and tests an outcome'
  },
  { key: 'ai_read', label: 'I read every section (required for AI-drafted modules)' }
];

const after = (decision: Decision, name: string | null): StatusChange => {
  switch (decision) {
    case 'sent_for_review':
      return { status: 'in_review' };
    case 'approved':
      return { reviewedBy: name, status: 'published' };
    case 'build_tested':
      return {};
    case 'changes_requested':
    case 'unpublished':
      return { status: 'draft', reviewedBy: null };
  }
};

export const coursePath = (id: string) => `content/courses/${id}/course.json`;
export const courseModulePath = (id: string) => `content/courses/modules/${id}/index.md`;

export const COURSE: ContentKind<CourseSummary> = {
  type: 'course',
  noun: 'course',
  path: coursePath,
  list: { folder: 'content/courses', entries: 'dirs', skip: ['modules'] },
  summarise: summariseCourse,
  withStatus: withBadgeStatus,
  onlyStatusChanged: onlyBadgeStatusChanged,
  after: (_c, decision, name) => after(decision, name),
  checklist: COURSE_CHECKLIST
};

export const COURSE_MODULE: ContentKind<CourseModuleSummary> = {
  type: 'course_module',
  noun: 'module',
  path: courseModulePath,
  list: { folder: 'content/courses/modules', entries: 'dirs' },
  summarise: summariseCourseModule,
  withStatus: (text, change) =>
    withStatus(text, {
      ...(change.status !== undefined ? { status: change.status } : {}),
      ...(change.reviewedBy !== undefined ? { reviewedBy: change.reviewedBy } : {})
    }),
  onlyStatusChanged,
  after: (_m, decision, name) => after(decision, name),
  checklist: COURSE_MODULE_CHECKLIST
};

/** One row of course_report (migration 0045); numbers are null when the group is too small. */
export interface CourseReportRow {
  course_id: string;
  module_id: string | null;
  small: boolean;
  people: number | null;
  passes: number | null;
  final_takers: number | null;
  final_passed: number | null;
  certificates: number | null;
  feedback: number | null;
  content: number | null;
  method: number | null;
  pace: number | null;
  usefulness: number | null;
}

/** "70%" from passed and takers, or "—" when hidden or none. */
export const passRate = (r: Pick<CourseReportRow, 'final_takers' | 'final_passed'>): string =>
  r.final_takers && r.final_passed !== null
    ? `${Math.round((r.final_passed * 100) / r.final_takers)}%`
    : '—';

/** The report as CSV (one row per course and module), small groups shown as "fewer than N". */
export function courseReportCsv(rows: CourseReportRow[], min: number): string {
  const head = [
    'course',
    'module',
    'people',
    'module passes',
    'final check takers',
    'final check passed',
    'pass rate',
    'certificates',
    'feedback forms',
    'content',
    'method',
    'pace',
    'usefulness'
  ];
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lines = rows.map((r) =>
    [
      r.course_id,
      r.module_id ?? '(whole course)',
      r.small ? `fewer than ${min}` : r.people,
      r.passes,
      r.final_takers,
      r.final_passed,
      r.module_id || r.small ? '' : passRate(r),
      r.certificates,
      r.feedback,
      r.content,
      r.method,
      r.pace,
      r.usefulness
    ]
      .map(cell)
      .join(',')
  );
  return [head.join(','), ...lines].join('\n') + '\n';
}

/** The endorsement block in course.json, always written expanded (as Prettier keeps it). */
export function withEndorsement(text: string, e: Endorsement | null): string {
  const re = /^([ \t]*)"endorsement": (?:null|\{[^{}]*\})(,?)$/m;
  const m = re.exec(text);
  if (!m) throw new Error('course.json has no "endorsement" entry the back office can change');
  const indent = m[1] ?? '';
  const comma = m[2] ?? '';
  const value =
    e === null
      ? 'null'
      : `{\n${[
          `"points": ${e.points}`,
          `"from": ${JSON.stringify(e.from)}`,
          `"to": ${JSON.stringify(e.to)}`,
          ...(e.reference ? [`"reference": ${JSON.stringify(e.reference)}`] : [])
        ]
          .map((l) => `${indent}  ${l}`)
          .join(',\n')}\n${indent}}`;
  const out = text.replace(re, `${indent}"endorsement": ${value}${comma}`);
  JSON.parse(out);
  return out;
}

/** One course's SACE status in the back office (course_endorsements, migration 0046). */
export interface EndorsementRecord {
  course_id: string;
  status: 'draft' | 'applied' | 'endorsed' | 'lapsed';
  reference: string | null;
  applied_on: string | null;
  points: number | null;
  valid_from: string | null;
  valid_to: string | null;
  notes: string | null;
}

/** "Renewal due" from 90 days before the end; "Ended" after it. */
export function renewal(r: EndorsementRecord | undefined, today: string): string | null {
  if (r?.status !== 'endorsed' || !r.valid_to) return null;
  if (r.valid_to < today) return 'Ended: apply again or mark it lapsed';
  const days = Math.round((Date.parse(r.valid_to) - Date.parse(today)) / 86_400_000);
  return days <= 90 ? `Renewal due: ends in ${days} days` : null;
}

/** The endorsement the certificates should print, from the back-office record. */
export const endorsementFrom = (r: EndorsementRecord | undefined): Endorsement | null =>
  r?.status === 'endorsed' && r.points && r.valid_from && r.valid_to
    ? {
        points: r.points,
        from: r.valid_from,
        to: r.valid_to,
        ...(r.reference ? { reference: r.reference } : {})
      }
    : null;

export const sameEndorsement = (a: Endorsement | null, b: Endorsement | null): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
