// Modules MOD-d1 (migration 0184; docs/specs/modules.md MOD-10 to MOD-13): an organisation's
// admin switches modules off for its classes and teachers (never on beyond what we granted),
// teachers switch them off for their own class, and admins ask for modules not included.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let org: string;
let classA: string;
let classB: string;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const learnerOn = async (module: string) =>
  (
    await one(
      t.owner<{ on: boolean }>(`select public.module_on_for_learner($1, $2) as on`, [
        module,
        learner
      ])
    )
  ).on;
const adultOn = async (module: string, who: string) =>
  (
    await one(
      t.owner<{ on: boolean }>(`select public.module_on_for_adult($1, $2) as on`, [module, who])
    )
  ).on;
const unit = (kind: string, id: string, module: string, off: boolean, who = ADMIN) =>
  t.as(who, `select public.set_module_unit($1, $2, $3, $4, $5)`, [org, module, kind, id, off]);
const classRow = async (cls: string, module: string, who = TEACHER) =>
  one(
    t.as<{ on_here: boolean; off_by: string | null; may_switch: boolean }>(
      who,
      `select on_here, off_by, may_switch from public.class_modules($1) where id = $2`,
      [cls, module]
    )
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  org = (
    await one(
      t.as<{ id: string }>(
        ADMIN,
        `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
      )
    )
  ).id;
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [org]);
  const make = async (name: string) =>
    (
      await one(
        t.as<{ id: string }>(ADMIN, `select public.create_class($1, $2, '3-4', 'en') as id`, [
          org,
          name
        ])
      )
    ).id;
  classA = await make('Grade 4A');
  classB = await make('Grade 4B');
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'teacher')`,
    [org, TEACHER]
  );
  await t.owner(`insert into public.class_staff (class_id, user_id) values ($1, $2)`, [
    classA,
    TEACHER
  ]);
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(ADMIN, `select enrol_token from public.classes where id = $1`, [
      classA
    ])
  );
  learner = (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Zola', 4, 'rocket', 'en', '1.1', 'female') as id`,
        [enrol_token]
      )
    )
  ).id;
  await t.owner(
    `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
    [classA, learner]
  );
});

describe('modules inside the organisation', () => {
  it('the admin switches a module off for one class only, and back on (MOD-11)', async () => {
    expect(await learnerOn('build_together')).toBe(true);
    await unit('class', classA, 'build_together', true);
    expect(await learnerOn('build_together')).toBe(false);
    const b = await one(
      t.owner<{ on: boolean }>(`select public.module_on_at('build_together', $1, $2) as on`, [
        org,
        classB
      ])
    );
    expect(b.on).toBe(true);
    // The parent's module list says so, as the school's own choice.
    const list = await t.as<{ module: string; stopped_by: string; organisation: string }>(
      PARENT,
      `select module, stopped_by, organisation from public.my_modules() where module = 'build_together'`
    );
    expect(list).toEqual([
      { module: 'build_together', stopped_by: 'organisation', organisation: 'Sizwe Primary' }
    ]);
    await unit('class', classA, 'build_together', false);
    expect(await learnerOn('build_together')).toBe(true);
  });

  it('switches a module off for one teacher (MOD-11)', async () => {
    expect(await adultOn('ai_helper', TEACHER)).toBe(true);
    await unit('teacher', TEACHER, 'ai_helper', true);
    expect(await adultOn('ai_helper', TEACHER)).toBe(false);
    expect(await adultOn('ai_helper', ADMIN)).toBe(true);
  });

  it('narrows only: admins only, their own units, never on beyond the grant (MOD-11, criterion 3)', async () => {
    await expect(unit('class', classA, 'build_together', true, TEACHER)).rejects.toThrow(
      /only the organisation's admin/
    );
    const [other] = await t.owner<{ id: string }>(
      `insert into public.organisations (kind, name) values ('club', 'Other club') returning id`
    );
    await expect(
      t.as(ADMIN, `select public.set_module_unit($1, 'build_together', 'class', $2, true)`, [
        org,
        other?.id
      ])
    ).rejects.toThrow(/not part of this organisation/);
    await t.as(
      ROOT,
      `select public.set_module_org_setting($1, 'build_together', 'off', 'Testing the module')`,
      [org]
    );
    await unit('class', classA, 'build_together', false);
    expect(await learnerOn('build_together')).toBe(false);
    const row = await one(
      t.as<{ granted: boolean; stopped_by: string }>(
        ADMIN,
        `select granted, stopped_by from public.org_modules($1) where id = 'build_together'`,
        [org]
      )
    );
    expect(row).toEqual({ granted: false, stopped_by: 'organisation' });
  });

  it('teachers switch off for their own class, unless the admin takes that away (MOD-13)', async () => {
    await t.as(TEACHER, `select public.set_class_module($1, 'submissions', true)`, [classA]);
    expect(await classRow(classA, 'submissions')).toEqual({
      on_here: false,
      off_by: 'teacher',
      may_switch: true
    });
    await t.as(TEACHER, `select public.set_class_module($1, 'submissions', false)`, [classA]);
    expect((await classRow(classA, 'submissions')).on_here).toBe(true);
    await expect(
      t.as(TEACHER, `select public.set_class_module($1, 'submissions', true)`, [classB])
    ).rejects.toThrow(/only the class's teachers/);
    // The admin's own switch-off can't be undone by the teacher.
    await unit('class', classA, 'submissions', true);
    expect((await classRow(classA, 'submissions')).off_by).toBe('admin');
    await expect(
      t.as(TEACHER, `select public.set_class_module($1, 'submissions', false)`, [classA])
    ).rejects.toThrow(/admin switched this off/);
    await t.as(ADMIN, `select public.set_module_teacher_rule($1, 'ai_helper_children', false)`, [
      org
    ]);
    expect((await classRow(classA, 'ai_helper_children')).may_switch).toBe(false);
    await expect(
      t.as(TEACHER, `select public.set_class_module($1, 'ai_helper_children', true)`, [classA])
    ).rejects.toThrow(/admin manages this module/);
  });

  it('asks for a module not included, and an owner grants it (MOD-12)', async () => {
    await t.as(
      ROOT,
      `select public.set_module_org_setting($1, 'price_list', 'off', 'Not part of the pilot')`,
      [org]
    );
    await expect(
      t.as(ADMIN, `select public.request_module($1, 'build_together', null)`, [org])
    ).rejects.toThrow(/already included/);
    await t.as(ADMIN, `select public.request_module($1, 'price_list', 'For our kit evening')`, [
      org
    ]);
    await expect(
      t.as(ADMIN, `select public.request_module($1, 'price_list', null)`, [org])
    ).rejects.toThrow(/already asked/);
    const [req] = await t.as<{ id: string; note: string; status: string }>(
      ROOT,
      `select id, note, status from public.module_requests_for_back_office()`
    );
    expect(req).toMatchObject({ note: 'For our kit evening', status: 'open' });
    await t.as(
      ROOT,
      `select public.answer_module_request($1, true, 'Granted for the pilot term')`,
      [req?.id]
    );
    const row = await one(
      t.as<{ granted: boolean; request: string }>(
        ADMIN,
        `select granted, request from public.org_modules($1) where id = 'price_list'`,
        [org]
      )
    );
    expect(row.request).toBe('granted');
    await expect(
      t.as(TEACHER, `select * from public.module_requests_for_back_office()`)
    ).rejects.toThrow(/only an owner/);
  });
});
