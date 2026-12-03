// Teacher courses TPD-5a (migration 0045): courses and modules reviewed in the back office, the PD
// manager role, course reports (counts only, minimum group size) and flagged reflections.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
const REVIEWER = '00000000-0000-4000-8000-000000000003';
const PD = '00000000-0000-4000-8000-000000000004';
const ANALYST = '00000000-0000-4000-8000-000000000005';
const TEACHERS = Array.from(
  { length: 11 },
  (_, i) => `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`
);
const PR = 'https://github.com/Rashidish/robots-for-all/pull/501';
const COURSE_TICKS = {
  outcomes: true,
  standards: true,
  caps: true,
  sources: true,
  safety: true,
  plain_language: true,
  final_check: true,
  practice: true,
  modules: true,
  ai_read: true
};
const MODULE_TICKS = {
  outcomes: true,
  standards: true,
  caps: true,
  sources: true,
  safety: true,
  plain_language: true,
  checks: true,
  ai_read: true
};
let t: TestDb;
let n = 0;
const id = () => (n++).toString(16).padStart(32, '0');
const today = () => new Date().toISOString().slice(0, 10);

const review = (
  type: string,
  item: string,
  user: string,
  decision: string,
  ticks: unknown = null
) =>
  t.as(user, `select public.record_review($1, $2, $3, $4, $5, $6) as id`, [
    type,
    item,
    decision,
    ticks,
    decision === 'approved' ? null : 'Needs a closer look at sources.',
    PR
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [EDITOR]: 'editor@example.org',
    [REVIEWER]: 'reviewer@example.org',
    [PD]: 'pd@example.org',
    [ANALYST]: 'analyst@example.org',
    ...Object.fromEntries(TEACHERS.map((u, i) => [u, `teacher${i}@example.org`]))
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const [user, role] of [
    [EDITOR, 'content_editor'],
    [REVIEWER, 'reviewer'],
    [PD, 'pd_manager'],
    [ANALYST, 'reports']
  ] as const) {
    await t.as(ROOT, `select public.grant_role($1, $2)`, [user, role]);
  }
  await t.owner(`insert into public.admin_profiles (user_id, reviewer_name) values ($1, 'Rev 3')`, [
    REVIEWER
  ]);
  for (const u of TEACHERS) await t.as(u, `select public.touch_adult()`);
});

describe('course reviews (migration 0045)', () => {
  it('a course needs every tick and has no build test', async () => {
    await review('course', 'crr-foundation', EDITOR, 'sent_for_review');
    await expect(
      review('course', 'crr-foundation', REVIEWER, 'approved', { ...COURSE_TICKS, sources: false })
    ).rejects.toThrow(/sources/);
    await review('course', 'crr-foundation', REVIEWER, 'approved', COURSE_TICKS);
    await expect(review('course', 'crr-foundation', ROOT, 'build_tested')).rejects.toThrow(
      /no build test/
    );
  });

  it('a module has its own checklist', async () => {
    await review('course_module', 'ct-unplugged', EDITOR, 'sent_for_review');
    await expect(
      review('course_module', 'ct-unplugged', REVIEWER, 'approved', COURSE_TICKS)
    ).rejects.toThrow(/checks/);
    await review('course_module', 'ct-unplugged', REVIEWER, 'approved', MODULE_TICKS);
    const rows = await t.owner<{ content_type: string; decision: string }>(
      `select content_type, decision::text as decision from public.content_reviews order by id`
    );
    expect(rows.map((r) => r.decision)).toEqual(['sent_for_review', 'approved']);
    expect(rows[0]?.content_type).toBe('course_module');
  });
});

const pass = (user: string, course: string, module: string) =>
  t.as(user, `select public.record_module_pass($1, $2, $3, $4::date)`, [
    id(),
    course,
    module,
    today()
  ]);
const report = (user: string) =>
  t.as<{
    course_id: string;
    module_id: string | null;
    small: boolean;
    people: number | null;
    passes: number | null;
    final_takers: number | null;
    final_passed: number | null;
    feedback: number | null;
    content: string | null;
  }>(user, `select * from public.course_report($1::date, $1::date)`, [today()]);

describe('course reports (migration 0045)', () => {
  it('only a PD manager or owner reads them, not the impact reports role', async () => {
    await expect(report(ANALYST)).rejects.toThrow(/PD manager/);
    await expect(report(TEACHERS[0] ?? '')).rejects.toThrow(/PD manager/);
    expect(await report(PD)).toEqual([]);
  });

  it('counts people and hides groups smaller than 10', async () => {
    for (const u of TEACHERS) {
      await pass(u, 'crr-foundation', 'ct-unplugged');
      await t.as(u, `select public.record_final_check($1, 'crr-foundation', $2, 12, $3::date)`, [
        id(),
        u === TEACHERS[0] ? 5 : 10,
        today()
      ]);
      await t.as(
        u,
        `select public.give_course_feedback($1, 'crr-foundation', null, 4, 5, 3, 4, $2, $3::date)`,
        [id(), 'Clear and useful.', today()]
      );
    }
    // A repeat adds a pass, not a person.
    await pass(TEACHERS[1] ?? '', 'crr-foundation', 'ct-unplugged');
    // Only three people in another course.
    for (const u of TEACHERS.slice(0, 3)) await pass(u, 'crr-senior', 'digital-concepts');

    const rows = await report(PD);
    const course = rows.find((r) => r.course_id === 'crr-foundation' && r.module_id === null);
    expect(course).toMatchObject({
      small: false,
      people: 11,
      passes: 12,
      final_takers: 11,
      final_passed: 10,
      feedback: 11
    });
    expect(Number(course?.content)).toBe(4);
    const module = rows.find((r) => r.module_id === 'ct-unplugged');
    expect(module).toMatchObject({ people: 11, passes: 12, final_takers: null });
    const small = rows.filter((r) => r.course_id === 'crr-senior');
    expect(small.length).toBeGreaterThan(0);
    for (const r of small) expect(r).toMatchObject({ small: true, people: null, passes: null });
  });

  it('shows feedback comments only from 10 or more, without contact details', async () => {
    for (const u of TEACHERS) {
      await t.as(
        u,
        `select public.give_course_feedback($1, 'crr-foundation', null, 4, 4, 4, 4, $2, $3::date)`,
        [
          id(),
          u === TEACHERS[0] ? 'Call me on 082 555 1234' : 'Loved the unplugged games.',
          today()
        ]
      );
    }
    const comments = await t.as<{ comment: string }>(
      PD,
      `select comment from public.course_feedback_comments('crr-foundation', $1::date, $1::date)`,
      [today()]
    );
    expect(comments).toHaveLength(10);
    expect(comments.every((c) => !c.comment.includes('082'))).toBe(true);
    const none = await t.as(
      PD,
      `select * from public.course_feedback_comments('crr-senior', $1::date, $1::date)`,
      [today()]
    );
    expect(none).toEqual([]);
  });
});

describe('flagged reflections (migration 0045)', () => {
  const reflect = (user: string, body: string) => {
    const rid = id();
    return t
      .as(user, `select public.give_reflection($1, 'crr-foundation', 'practice', $2, $3::date)`, [
        rid,
        body,
        today()
      ])
      .then(() => rid);
  };

  it('lists only flagged ones, without who wrote them; fine or remove, audited', async () => {
    await reflect(TEACHERS[0] ?? '', 'The learners loved the robot dance.');
    const a = await reflect(TEACHERS[1] ?? '', 'Email me at someone@example.org for photos.');
    const b = await reflect(TEACHERS[2] ?? '', 'See www.example.org for my notes.');

    await expect(t.as(ANALYST, `select * from public.flagged_reflections()`)).rejects.toThrow(
      /PD manager/
    );
    const list = await t.as<Record<string, unknown>>(
      PD,
      `select * from public.flagged_reflections()`
    );
    expect(list.map((r) => r['id']).sort()).toEqual([a, b].sort());
    expect(Object.keys(list[0] ?? {}).sort()).toEqual([
      'body',
      'course_id',
      'given_on',
      'id',
      'kind'
    ]);

    await t.as(PD, `select public.check_reflection($1, 'remove')`, [a]);
    await t.as(PD, `select public.check_reflection($1, 'fine')`, [b]);
    expect(await t.as(PD, `select * from public.flagged_reflections()`)).toEqual([]);
    await expect(t.as(PD, `select public.check_reflection($1, 'fine')`, [a])).rejects.toThrow(
      /not waiting/
    );

    const [removed] = await t.owner<{ body: string }>(
      `select body from public.course_reflections where id = $1`,
      [a]
    );
    expect(removed?.body).toBe('(removed by Robots For All)');
    // The teacher still sees their reflection as done.
    const mine = await t.as(TEACHERS[1] ?? '', `select id from public.course_reflections`);
    expect(mine).toHaveLength(1);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'courses.reflection_%' order by id`
    );
    expect(audit.map((r) => r.action)).toEqual([
      'courses.reflection_remove',
      'courses.reflection_fine'
    ]);
  });
});
