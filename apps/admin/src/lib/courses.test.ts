// Content → Courses (teacher PD spec §7, TPD-5a): courses and modules are reviewed like Machines
// topics, with no build test; course reports hide small groups.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COURSE,
  COURSE_MODULE,
  courseReportCsv,
  passRate,
  summariseCourse,
  summariseCourseModule
} from './courses';
import { possibleDecisions } from './kinds';
import { canManageCourses, canSeeCourses } from './roles';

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
