// Content → Courses (teacher PD spec §7, TPD-5a): courses and modules are reviewed like Machines
// topics, with no build test; course reports hide small groups.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COURSE,
  COURSE_MODULE,
  courseReportCsv,
  endorsementFrom,
  type EndorsementRecord,
  passRate,
  renewal,
  sameEndorsement,
  summariseCourse,
  summariseCourseModule,
  withEndorsement
} from './courses';
import { possibleDecisions } from './kinds';
import { canManageCourses, canReadCourseReports, canSeeCourses } from './roles';

const course = readFileSync('content/courses/crr-foundation/course.json', 'utf8');
const module = readFileSync('content/courses/modules/ct-unplugged/index.md', 'utf8');

describe('Content → Courses', () => {
  it('reads a course: title, hours, modules, status; never a build test', () => {
    const c = summariseCourse('crr-foundation', course);
    expect(c.title.length).toBeGreaterThan(5);
    expect(c.modules).toContain('ct-unplugged');
    expect(c.hours).toBeGreaterThan(0);
    expect(c.buildTestedBy).toBe('n/a');
    expect(possibleDecisions({ ...c, status: 'in_review', reviewedBy: null })).toEqual([
      'approved',
      'changes_requested'
    ]);
  });

  it('approving a course changes only its status lines', () => {
    const c = { ...summariseCourse('crr-foundation', course), status: 'in_review' as const };
    const approved = COURSE.withStatus(course, COURSE.after(c, 'approved', 'Reviewer 3'));
    expect(JSON.parse(approved)).toMatchObject({ status: 'published', reviewed_by: 'Reviewer 3' });
    expect(COURSE.onlyStatusChanged(course, approved)).toBe(true);
    expect(COURSE.onlyStatusChanged(course, approved.replace('"hours"', '"hour"'))).toBe(false);
    const back = COURSE.withStatus(approved, COURSE.after(c, 'changes_requested', null));
    expect(JSON.parse(back)).toMatchObject({ status: 'draft', reviewed_by: null });
  });

  it('reads and approves a module', () => {
    const m = summariseCourseModule('ct-unplugged', module);
    expect(m.minutes).toBeGreaterThan(0);
    expect(m.standards.length).toBeGreaterThan(0);
    expect(m.standards.every((n) => n >= 1 && n <= 10)).toBe(true);
    expect(m.outcomes.length).toBeGreaterThanOrEqual(2);
    expect(m.outcomes.every((o) => !o.startsWith('"'))).toBe(true);
    expect(m.buildTestedBy).toBe('n/a');
    const approved = COURSE_MODULE.withStatus(
      module,
      COURSE_MODULE.after(m, 'approved', 'Reviewer 3')
    );
    expect(approved).toMatch(/^status: published$/m);
    expect(approved).toMatch(/^reviewed_by: "Reviewer 3"$/m);
    expect(COURSE_MODULE.onlyStatusChanged(module, approved)).toBe(true);
  });

  it('the checklists match the database (migration 0045)', () => {
    const sql = readFileSync(
      join(import.meta.dirname, '../../../../packages/db/migrations/0045_course_back_office.sql'),
      'utf8'
    );
    const keys = (type: string) =>
      [
        ...(new RegExp(`when '${type}' then array\\[([^\\]]*)\\]`).exec(sql)?.[1] ?? '').matchAll(
          /'([a-z_]+)'/g
        )
      ].map((m) => m[1]);
    expect(COURSE.checklist.map((c) => c.key)).toEqual(keys('course'));
    expect(COURSE_MODULE.checklist.map((c) => c.key)).toEqual(keys('course_module'));
  });

  it('the course list skips the shared modules folder', () => {
    expect(COURSE.list.skip).toContain('modules');
  });

  it('PD managers see courses and manage reports; reviewers only see', () => {
    expect(canSeeCourses(['pd_manager'])).toBe(true);
    expect(canManageCourses(['pd_manager'])).toBe(true);
    expect(canSeeCourses(['reviewer'])).toBe(true);
    expect(canManageCourses(['reviewer'])).toBe(false);
    expect(canManageCourses(['reports'])).toBe(false);
    expect(canManageCourses(['owner'])).toBe(true);
  });

  it('the SACE reviewer reads courses and reports, but manages nothing (PD-10)', () => {
    expect(canSeeCourses(['sace_reviewer'])).toBe(true);
    expect(canReadCourseReports(['sace_reviewer'])).toBe(true);
    expect(canManageCourses(['sace_reviewer'])).toBe(false);
    expect(canReadCourseReports(['reviewer'])).toBe(false);
  });
});

describe('course reports', () => {
  const row = {
    course_id: 'crr-foundation',
    module_id: null,
    small: false,
    people: 12,
    passes: 30,
    final_takers: 10,
    final_passed: 7,
    certificates: 6,
    feedback: 10,
    content: 4.2,
    method: 4,
    pace: 3.5,
    usefulness: 4.8
  };

  it('pass rate from takers and passes', () => {
    expect(passRate(row)).toBe('70%');
    expect(passRate({ final_takers: null, final_passed: null })).toBe('—');
  });

  it('CSV shows small groups as "fewer than N"', () => {
    const csv = courseReportCsv(
      [
        row,
        {
          ...row,
          course_id: 'crr-senior',
          small: true,
          people: null,
          passes: null,
          final_takers: null,
          final_passed: null,
          certificates: null,
          feedback: null,
          content: null,
          method: null,
          pace: null,
          usefulness: null
        }
      ],
      10
    );
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('crr-foundation,(whole course),12,30,10,7,70%,6,10,4.2,4,3.5,4.8');
    expect(lines[2]).toBe('crr-senior,(whole course),fewer than 10,,,,,,,,,,');
  });
});

describe('SACE endorsement (TPD-5b)', () => {
  const record: EndorsementRecord = {
    course_id: 'crr-foundation',
    status: 'endorsed',
    reference: 'ACT-9',
    applied_on: '2027-02-01',
    points: 15,
    valid_from: '2027-04-01',
    valid_to: '2030-03-31',
    notes: null
  };

  it('the record gives the endorsement the certificates should print', () => {
    expect(endorsementFrom(record)).toEqual({
      points: 15,
      from: '2027-04-01',
      to: '2030-03-31',
      reference: 'ACT-9'
    });
    expect(endorsementFrom({ ...record, status: 'applied' })).toBeNull();
    expect(endorsementFrom(undefined)).toBeNull();
    expect(sameEndorsement(null, endorsementFrom({ ...record, status: 'lapsed' }))).toBe(true);
  });

  it('writes the endorsement into course.json and back, keeping everything else', () => {
    const on = withEndorsement(course, endorsementFrom(record));
    expect(JSON.parse(on)).toMatchObject({
      endorsement: { points: 15, from: '2027-04-01', to: '2030-03-31', reference: 'ACT-9' }
    });
    const without = (t: string) => ({ ...JSON.parse(t), endorsement: 'x' }) as unknown;
    expect(without(on)).toEqual(without(course));
    // Expanded, as Prettier keeps it.
    expect(on).toMatch(/^ {2}"endorsement": \{\n {4}"points": 15,$/m);
    const changed = withEndorsement(on, { points: 20, from: '2027-04-01', to: '2030-03-31' });
    expect(JSON.parse(changed).endorsement).toEqual({
      points: 20,
      from: '2027-04-01',
      to: '2030-03-31'
    });
    expect(withEndorsement(changed, null)).toBe(course);
  });

  it('renewal is due 90 days before the end', () => {
    expect(renewal(record, '2029-12-01')).toBeNull();
    expect(renewal(record, '2030-01-31')).toBe('Renewal due: ends in 59 days');
    expect(renewal(record, '2030-04-01')).toMatch(/^Ended/);
    expect(renewal({ ...record, status: 'applied' }, '2030-04-01')).toBeNull();
  });
});
