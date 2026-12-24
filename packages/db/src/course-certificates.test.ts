// Teacher courses TPD-2 (migration 0044): practice reflections, the locked SACE number and course
// certificate codes.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000021';
const OTHER = '00000000-0000-4000-8000-000000000022';
const COURSE = 'crr-foundation';
const MODULES = ['caps-subject-foundation', 'ct-unplugged'];
let t: TestDb;
const today = () => new Date().toISOString().slice(0, 10);
let n = 0;
const id = () => (n++).toString(16).padStart(32, '0');
const LOCKED = 'ab'.repeat(40);

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [OTHER]: 'other@example.org' });
  for (const u of [TEACHER, OTHER]) await t.as(u, `select public.touch_adult()`);
});

const reflect = (user: string, body: string, kind = 'practice', course = COURSE) =>
  t.as(user, `select public.give_reflection($1, $2, $3, $4, $5::date)`, [
    id(),
    course,
    kind,
    body,
    today()
  ]);

const code = (user = TEACHER, modules = MODULES) =>
  t.service<{ code: string; issued_on: string }>(
    `select * from public.course_certificate_code($1, $2, $3)`,
    [user, COURSE, modules]
  );

/** Everything a certificate needs, with the shared module passed in another course. */
async function complete(user: string) {
  await t.as(user, `select public.record_module_pass($1, 'crr-intermediate', $2, $3::date)`, [
    id(),
    MODULES[0],
    today()
  ]);
  await t.as(user, `select public.record_module_pass($1, $2, $3, $4::date)`, [
    id(),
    COURSE,
    MODULES[1],
    today()
  ]);
  await t.as(user, `select public.record_final_check($1, $2, 4, 5, $3::date)`, [
    id(),
    COURSE,
    today()
  ]);
  await t.as(user, `select public.give_course_feedback($1, $2, null, 4, 4, 4, 4, null, $3::date)`, [
    id(),
    COURSE,
    today()
  ]);
  await reflect(user, 'We played the robot game with arrow cards and the class debugged it.');
}

describe('practice reflections (PD-3)', () => {
  it('keeps a reflection of up to 300 words; each adult reads only their own', async () => {
    await reflect(TEACHER, 'word '.repeat(300));
    await expect(reflect(TEACHER, 'word '.repeat(301))).rejects.toThrow(/course_reflections_words/);
    await expect(reflect(TEACHER, 'x', 'diary')).rejects.toThrow(/course_reflections_kind/);
    expect(await t.as(TEACHER, `select kind from public.course_reflections`)).toHaveLength(1);
    expect(await t.as(OTHER, `select kind from public.course_reflections`)).toHaveLength(0);
  });

  it('flags only reflections that may hold contact details, ID numbers or links', async () => {
    await reflect(TEACHER, 'The class loved it; 3 groups of 4 finished in 20 minutes.');
    await reflect(TEACHER, 'Call me on 082 555 1234 about it.');
    await reflect(TEACHER, 'Email teacher@example.org');
    await reflect(TEACHER, 'See www.example.org');
    expect(
      (
        await t.as<{ flagged: boolean }>(
          TEACHER,
          `select flagged from public.course_reflections order by received_at, id`
        )
      ).map((r) => r.flagged)
    ).toEqual([false, true, true, true]);
  });
});

describe('SACE number (PD-8)', () => {
  it('is saved locked by the service only; the teacher sees whether, and can remove it', async () => {
    expect(await t.as(TEACHER, `select public.my_sace_saved() as saved`)).toEqual([
      { saved: false }
    ]);
    await expect(
      t.as(TEACHER, `select public.save_sace_number($1, decode($2, 'hex'), 1)`, [TEACHER, LOCKED])
    ).rejects.toThrow(/permission denied/);
    await t.service(`select public.save_sace_number($1, decode($2, 'hex'), 1)`, [TEACHER, LOCKED]);
    await expect(t.as(TEACHER, `select * from public.teacher_sace_numbers`)).rejects.toThrow(
      /permission denied/
    );
    expect(await t.as(TEACHER, `select public.my_sace_saved() as saved`)).toEqual([
      { saved: true }
    ]);
    expect(await t.as(OTHER, `select public.my_sace_saved() as saved`)).toEqual([{ saved: false }]);
    await t.as(TEACHER, `select public.remove_sace_number()`);
    expect(await t.as(TEACHER, `select public.my_sace_saved() as saved`)).toEqual([
      { saved: false }
    ]);
    const actions = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'privacy.sace%' order by id`
    );
    expect(actions.map((a) => a.action)).toEqual([
      'privacy.sace_number_saved',
      'privacy.sace_number_removed'
    ]);
  });

  it('is rotated with the name key', async () => {
    await t.service(`select public.save_sace_number($1, decode($2, 'hex'), 1)`, [TEACHER, LOCKED]);
    const rows = await t.service<{ kind: string; id: string; name_key: number }>(
      `select kind, id, name_key from public.names_to_rekey(2, 10)`
    );
    expect(rows).toEqual([{ kind: 'sace', id: TEACHER, name_key: 1 }]);
    const saved = await t.service<{ n: number }>(`select public.rekey_names($1::jsonb) as n`, [
      JSON.stringify([
        { kind: 'sace', id: TEACHER, name: `\\x${'cd'.repeat(40)}`, name_key: 2, old_name_key: 1 }
      ])
    ]);
    expect(saved).toEqual([{ n: 1 }]);
    expect(await t.service(`select * from public.name_key_counts()`)).toEqual([
      { key_version: 2, values_locked: 1 }
    ]);
  });
});

describe('course certificates (PD-7)', () => {
  it('only once every module, the final check, feedback and the practice task are done', async () => {
    await expect(code()).rejects.toThrow(/not yet: modules, final, feedback, practice/);
    await complete(TEACHER);
    const [first] = await code();
    expect(first?.code).toMatch(/^RFA-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{2}$/);
    // The same code on every printing.
    expect((await code())[0]?.code).toBe(first?.code);
    await expect(code(OTHER)).rejects.toThrow(/not yet/);
    // A module listed but never passed blocks it.
    await complete(OTHER);
    await expect(code(OTHER, [...MODULES, 'ai-basics'])).rejects.toThrow(/not yet: modules$/);
    // Teachers can't ask for codes themselves.
    await expect(
      t.as(TEACHER, `select * from public.course_certificate_code($1, $2, $3)`, [
        TEACHER,
        COURSE,
        MODULES
      ])
    ).rejects.toThrow(/permission denied/);
  });

  it('checks on /verify/ with the course and date, never a name; outlives the account', async () => {
    await complete(TEACHER);
    const [made] = await code();
    const verify = () =>
      t.db
        .query<Record<string, unknown>>(`select * from public.verify_certificate($1)`, [made?.code])
        .then((r) => r.rows[0]);
    expect(await verify()).toMatchObject({
      badge_id: null,
      course_id: COURSE,
      issued_by_label: 'Robots For All',
      valid: true
    });
    await t.owner(`delete from auth.users where id = $1`, [TEACHER]);
    expect(await verify()).toMatchObject({ course_id: COURSE, valid: true });
  });
});

describe('course certificates as a sub-switch (migration 0422, modules MOD-g4m)', () => {
  it('off, no new code is made; a code already given is still returned and still checks', async () => {
    await complete(TEACHER);
    const [made] = await code();
    await complete(OTHER);
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('teacher_courses.certificates', 'platform', false, 'Paused for testing')`
    );
    await expect(code(OTHER)).rejects.toThrow(/Course certificates are switched off/);
    expect((await code())[0]?.code).toBe(made?.code);
    const [checked] = (
      await t.db.query<{ valid: boolean }>(`select valid from public.verify_certificate($1)`, [
        made?.code
      ])
    ).rows;
    expect(checked?.valid).toBe(true);
    await t.owner(
      `delete from public.module_sub_values where sub = 'teacher_courses.certificates'`
    );
    expect((await code(OTHER))[0]?.code).toMatch(/^RFA-/);
  });
});
