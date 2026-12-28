// Allowances AL-a1 and AL-a2 (migrations 0538, 0539; docs/specs/allowances.md AL-1 to AL-4, AL-9, AL-11, AL-17):
// what a school or club teaches free, as limits on the accounts module, refused by the database
// while the platform switch is on; nothing deleted or locked.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const SECOND = '00000000-0000-4000-8000-000000000012';
const MOM = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let org: string;
let cls: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const switchOn = (on = true, who = ROOT) =>
  t.as(who, `select public.set_allowances_on($1, 'The owner decided this today')`, [on]);
const makeClass = (who: string, name: string, band: string) =>
  one(
    t.as<{ id: string }>(who, `select public.create_class($1, $2, $3, 'en') as id`, [
      org,
      name,
      band
    ])
  ).then((r) => r.id);
let n = 0;
const addLearner = async (to: string) => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, grade, gender) values ($1, 4, 'female') returning id`,
      [`Learner ${++n}`]
    )
  );
  await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
    to,
    id
  ]);
  return id;
};
const learners = async (c: string) =>
  Number(
    (
      await one(
        t.owner<{ n: string }>(
          `select count(*) as n from public.class_learners where class_id = $1`,
          [c]
        )
      )
    ).n
  );
const setLimit = (id: string, level: string, value: number | null, unit?: [string, string]) =>
  t.as(
    level === 'unit' ? ADMIN : ROOT,
    `select public.set_module_limit($1, $2, null, $3, $4, $5, $6, 'Allowance for the pilot')`,
    [id, level, level === 'platform' ? null : org, unit?.[0] ?? null, unit?.[1] ?? null, value]
  );
let w = 0;
const waiting = (c: string) =>
  t.service(`select public.create_pending_enrolment($1, $2, 4, $3, 1, $4, 1, $5, 'female')`, [
    c,
    ADMIN,
    Buffer.from([1, 2, 3]),
    Buffer.from([4, 5, 6]),
    String(++w).padStart(64, 'b')
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [SECOND]: 'second@example.org',
    [MOM]: 'mom@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, SECOND, MOM]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [org]);
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'teacher')`,
    [org, SECOND]
  );
  cls = await makeClass(ADMIN, 'Grade 4A', '3-4');
});

describe('allowances (AL-a1)', () => {
  it('with the switch off, classes behave as today (AL-17, acceptance 7)', async () => {
    await makeClass(ADMIN, 'Grade 4B', '3-4');
    await makeClass(ADMIN, 'Grade 5A', '5-6');
    await makeClass(SECOND, 'Grade 6A', '5-6');
    for (let i = 0; i < 41; i++) await addLearner(cls);
    expect(await learners(cls)).toBe(41);
  });

  it('the default: one teacher, one grade, one class, 40 learners (acceptance 1)', async () => {
    await switchOn();
    await expect(makeClass(ADMIN, 'Grade 5A', '5-6')).rejects.toThrow(/allowance is 1 grade:/);
    await expect(makeClass(ADMIN, 'Grade 4B', '3-4')).rejects.toThrow(
      /allowance is 1 class per teacher/
    );
    await expect(makeClass(SECOND, 'Grade 4C', '3-4')).rejects.toThrow(/allowance is 1 teacher:/);
    for (let i = 0; i < 40; i++) await addLearner(cls);
    await expect(addLearner(cls)).rejects.toThrow(/this class is full: its allowance is 40/);
    expect(await learners(cls)).toBe(40);
    const classes = await t.owner(`select id from public.classes where organisation_id = $1`, [
      org
    ]);
    expect(classes).toHaveLength(1);
  });

  it('switching on or lowering deletes and locks nothing (AL-9, acceptance 2)', async () => {
    const second = await makeClass(SECOND, 'Grade 6A', '5-6');
    for (let i = 0; i < 41; i++) await addLearner(cls);
    await switchOn();
    await setLimit('accounts.learners_per_class', 'platform', 10);
    expect(await learners(cls)).toBe(41);
    expect(
      await t.owner(`select id from public.classes where organisation_id = $1`, [org])
    ).toHaveLength(2);
    await expect(addLearner(cls)).rejects.toThrow(/class is full/);
    await expect(addLearner(second)).rejects.toThrow(/allowance is 40 learners/);
    // A learner already in the class is still in it; the class still takes its own staff.
    await t.owner(
      `delete from public.class_learners where class_id = $1 and learner_id in
      (select learner_id from public.class_learners where class_id = $1 limit 31)`,
      [cls]
    );
    await addLearner(second);
  });

  it('more teachers, grades and classes once the owner raises the values', async () => {
    await switchOn();
    await setLimit('accounts.grades_per_organisation', 'platform', 2);
    await setLimit('accounts.classes_per_teacher', 'platform', 2);
    await makeClass(ADMIN, 'Grade 5A', '5-6');
    await expect(makeClass(ADMIN, 'Grade 7A', '7-9')).rejects.toThrow(/allowance is 2 grades/);
    await expect(makeClass(SECOND, 'Grade 4C', '3-4')).rejects.toThrow(/allowance is 1 teacher:/);
    await setLimit('accounts.teachers_per_organisation', 'platform', 2);
    await expect(makeClass(SECOND, 'Grade 4C', '3-4')).rejects.toThrow(
      /allowance is 1 teacher per grade/
    );
    // On Modules → Limits a level narrows the one above (MOD-24); raising one school is an
    // allowance level (AL-b1).
    await expect(setLimit('accounts.teachers_per_grade', 'organisation', 2)).rejects.toThrow(
      /no looser/
    );
    await setLimit('accounts.teachers_per_grade', 'platform', 2);
    await makeClass(SECOND, 'Grade 4C', '3-4');
  });

  it("the organisation's admin narrows a class, never widens it (acceptance 5)", async () => {
    await switchOn();
    await setLimit('accounts.learners_per_class', 'unit', 3, ['class', cls]);
    for (let i = 0; i < 3; i++) await addLearner(cls);
    await expect(addLearner(cls)).rejects.toThrow(/allowance is 3 learners/);
    await expect(
      setLimit('accounts.learners_per_class', 'unit', 60, ['class', cls])
    ).rejects.toThrow(/looser/);
  });

  it('waiting enrolments count, so a confirmed one always fits', async () => {
    await switchOn();
    await setLimit('accounts.learners_per_class', 'unit', 2, ['class', cls]);
    await addLearner(cls);
    await waiting(cls);
    await expect(waiting(cls)).rejects.toThrow(/class is full/);
  });

  it('a term move changes the grade inside the allowance (AL-8)', async () => {
    await switchOn();
    await t.owner(`update public.classes set grade_band = '5-6' where id = $1`, [cls]);
    await setLimit('accounts.classes_per_teacher', 'platform', 2);
    const b = await makeClass(ADMIN, 'Grade 5B', '5-6');
    await expect(
      t.owner(`update public.classes set grade_band = '7-9' where id = $1`, [b])
    ).rejects.toThrow(/allowance is 1 grade:/);
  });

  it('reaches schools and clubs only; families have no allowance (AL-3)', async () => {
    await switchOn();
    const { id: fam } = await one(
      t.as<{ id: string }>(MOM, `select public.create_family_group() as id`)
    );
    const { org: famOrg } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.classes where id = $1`, [
        fam
      ])
    );
    const rows = await t.owner<{ school: boolean; family: boolean }>(
      `select public.allowance_applies($1) as school, public.allowance_applies($2) as family`,
      [org, famOrg]
    );
    expect(rows).toEqual([{ school: true, family: false }]);
  });

  it('only an owner switches allowances, with a reason, in the audit log', async () => {
    await expect(switchOn(true, ADMIN)).rejects.toThrow(/only an owner/);
    await expect(t.as(ROOT, `select public.set_allowances_on(true, 'short')`)).rejects.toThrow(
      /reason/
    );
    await switchOn();
    const [r] = await t.as<{ on: boolean }>(ADMIN, `select public.allowances_on() as on`);
    expect(r?.on).toBe(true);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'allowances.switch'`
    );
    expect(audit).toHaveLength(1);
  });
});

describe('allowances: grades that may be chosen, and clubs (AL-a2)', () => {
  const setGrades = (level: string, bands: string[] | null, who = ROOT, at = org) =>
    t.as(who, `select public.set_allowance_grades($1, $2, $3, 'Grades for the pilot term')`, [
      level,
      level === 'platform' ? null : at,
      bands
    ]);
  const allowed = async (at = org) =>
    (await one(t.owner<{ b: string[] }>(`select public.allowance_grades_for($1) as b`, [at]))).b;

  it('every grade until a list is set; the platform and school lists both apply', async () => {
    expect(await allowed()).toEqual(['R-2', '3-4', '5-6', '7-9', '10-12', 'mixed']);
    await setGrades('platform', ['3-4', '5-6', '7-9']);
    await setGrades('organisation', ['5-6', '7-9', '10-12']);
    expect(await allowed()).toEqual(['5-6', '7-9']);
    await setGrades('organisation', null);
    expect(await allowed()).toEqual(['3-4', '5-6', '7-9']);
  });

  it('a class outside the list is refused while allowances are on; nothing is taken away', async () => {
    await setGrades('platform', ['5-6']);
    await t.owner(`delete from public.class_staff where class_id = $1`, [cls]);
    await setLimit('accounts.grades_per_organisation', 'platform', 3);
    // Off: as today.
    const b = await makeClass(ADMIN, 'Grade 7A', '7-9');
    await t.owner(`delete from public.class_staff where class_id = $1`, [b]);
    await switchOn();
    await expect(makeClass(ADMIN, 'Grade 4B', '3-4')).rejects.toThrow(
      /allowance doesn't include grades 3-4/
    );
    // Classes already in a band off the list keep it (AL-9); a term move into it is refused.
    expect(
      await t.owner(`select id from public.classes where organisation_id = $1`, [org])
    ).toHaveLength(2);
    await expect(
      t.owner(`update public.classes set grade_band = '10-12' where id = $1`, [b])
    ).rejects.toThrow(/doesn't include grades 10-12/);
    await makeClass(ADMIN, 'Grade 5A', '5-6');
  });

  it('only an owner sets grades, for the platform or a school, with real bands, audited', async () => {
    await expect(setGrades('platform', ['5-6'], ADMIN)).rejects.toThrow(/only an owner/);
    await expect(setGrades('platform', ['8-9'])).rejects.toThrow(/no such grade/);
    await expect(setGrades('platform', [])).rejects.toThrow(/at least one/);
    await expect(setGrades('kind', ['5-6'])).rejects.toThrow(/platform or one school/);
    await setGrades('platform', ['5-6', '3-4', '5-6']);
    expect(await allowed()).toEqual(['3-4', '5-6']);
    const audit = await t.owner(
      `select 1 from public.audit_log where action = 'allowances.grades'`
    );
    expect(audit).toHaveLength(1);
    const rows = await t.as<{ level: string }>(
      ROOT,
      `select level from public.allowance_grades_values()`
    );
    expect(rows).toEqual([{ level: 'platform' }]);
    await expect(t.as(ADMIN, `select * from public.allowance_grades_values()`)).rejects.toThrow(
      /only an owner/
    );
  });

  it("a club's second group of the same ages fits one grade; new ages wait", async () => {
    const { id: club } = await one(
      t.as<{ id: string }>(
        ADMIN,
        `select public.register_organisation('club', 'Sizwe Robot Club', 'Limpopo', null, null) as id`
      )
    );
    await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [club]);
    await switchOn();
    await setLimit('accounts.classes_per_teacher', 'platform', 3);
    await setGrades('platform', ['5-6']);
    const group = async (name: string, from: number, to: number) => {
      const { id } = await one(
        t.as<{ id: string }>(ADMIN, `select public.create_class($1, $2, 'mixed', 'en') as id`, [
          club,
          name
        ])
      );
      await t.as(ADMIN, `select public.set_class_ages($1, $2, $3)`, [id, from, to]);
    };
    await group('Robot Club A', 8, 12);
    await group('Robot Club B', 8, 12);
    await expect(group('Robot Club C', 13, 15)).rejects.toThrow(/allowance is 1 grade:/);
  });
});

describe('allowance levels, dates and grace (AL-b1)', () => {
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Johannesburg' }));
  const day = (offset: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const setLevel = (
    level: string,
    match: string | null,
    value: number,
    opts: { starts?: string; ends?: string; grace?: number; who?: string; limit?: string } = {}
  ) =>
    one(
      t.as<{ id: string }>(
        opts.who ?? ROOT,
        `select public.set_allowance_value($1, $2, $3, $4, $5, $6, $7, $8, 'Allowance level for the pilot') as id`,
        [
          opts.limit ?? 'accounts.learners_per_class',
          level,
          level === 'organisation' ? null : match,
          level === 'organisation' ? org : null,
          value,
          opts.starts ?? null,
          opts.ends ?? null,
          opts.grace ?? null
        ]
      )
    ).then((r) => r.id);
  const value = async (limit = 'accounts.learners_per_class', unit?: [string, string]) =>
    Number(
      (
        await one(
          t.owner<{ v: string }>(`select public.module_limit_value($1, $2, $3, $4) as v`, [
            limit,
            org,
            unit?.[0] ?? null,
            unit?.[1] ?? null
          ])
        )
      ).v
    );
  const facts = (noFee: boolean | null, district: string | null) =>
    t.as(ROOT, `select public.set_organisation_school_facts($1, $2, $3, 'From the EMIS record')`, [
      org,
      noFee,
      district
    ]);

  it('the most specific level in force wins, and may raise or lower (AL-6, acceptance 4)', async () => {
    await t.owner(`update public.organisations set quintile = 2 where id = $1`, [org]);
    await facts(true, 'Vhembe');
    expect(await value()).toBe(40);
    await setLevel('kind', 'school', 35);
    expect(await value()).toBe(35);
    await setLevel('school_type', 'no_fee', 45);
    expect(await value()).toBe(45);
    // Two values at one level: the more generous.
    await setLevel('school_type', 'q2', 50);
    expect(await value()).toBe(50);
    await setLevel('province', 'limpopo', 55);
    expect(await value()).toBe(55);
    await setLevel('district', 'Vhembe', 30);
    expect(await value()).toBe(30);
    await setLevel('package', 'programme', 60);
    expect(await value()).toBe(30);
    await t.owner(
      `insert into public.organisation_packages (organisation_id, package_id, reason)
       values ($1, 'programme', 'The pilot programme')`,
      [org]
    );
    expect(await value()).toBe(60);
    await setLevel('organisation', null, 70, { ends: day(90) });
    expect(await value()).toBe(70);
    // A school in another district and province, or fee-paying, doesn't match those levels.
    await facts(false, 'Capricorn');
    await t.owner(`delete from public.organisation_packages where organisation_id = $1`, [org]);
    await t.owner(`delete from public.allowance_values where level = 'organisation'`);
    await t.owner(
      `update public.organisations set quintile = 4, province = 'Gauteng' where id = $1`,
      [org]
    );
    expect(await value()).toBe(35);
  });

  it('always inside the bounds in code, and the admin narrows but never widens (acceptance 5)', async () => {
    await expect(setLevel('kind', 'school', 5000)).rejects.toThrow(/between 1 and 1000/);
    await setLevel('organisation', null, 80, { ends: day(30) });
    expect(await value()).toBe(80);
    await t.as(
      ADMIN,
      `select public.set_module_limit('accounts.learners_per_class', 'unit', null, $1, 'class', $2, 60, 'Our classroom has 60 desks')`,
      [org, cls]
    );
    expect(await value('accounts.learners_per_class', ['class', cls])).toBe(60);
    await expect(
      t.as(
        ADMIN,
        `select public.set_module_limit('accounts.learners_per_class', 'unit', null, $1, 'class', $2, 90, 'More than the exception')`,
        [org, cls]
      )
    ).rejects.toThrow(/no looser than the level above \(80\)/);
  });

  it('a raised value lets the server take more, then the grace, then the level above (AL-7, acceptance 3)', async () => {
    await switchOn();
    await setLevel('organisation', null, 2, {
      limit: 'accounts.grades_per_organisation',
      ends: day(10)
    });
    await setLevel('organisation', null, 2, {
      limit: 'accounts.classes_per_teacher',
      ends: day(10)
    });
    await makeClass(ADMIN, 'Grade 5A', '5-6');
    // Ended 10 days ago, with 30 days' grace: still in force.
    await t.owner(
      `update public.allowance_values set ends_on = $1 where limit_id = 'accounts.grades_per_organisation'`,
      [day(-10)]
    );
    expect(await value('accounts.grades_per_organisation')).toBe(2);
    // Past the grace: the level above again; the second grade's class is kept (AL-9).
    await t.owner(
      `update public.allowance_values set ends_on = $1, grace_days = 5 where limit_id = 'accounts.grades_per_organisation'`,
      [day(-10)]
    );
    expect(await value('accounts.grades_per_organisation')).toBe(1);
    await expect(makeClass(ADMIN, 'Grade 7A', '7-9')).rejects.toThrow(/allowance is 1 grade:/);
    expect(
      await t.owner(`select id from public.classes where organisation_id = $1`, [org])
    ).toHaveLength(2);
  });

  it('a value that starts later is not in force yet', async () => {
    await setLevel('kind', 'school', 25, { starts: day(5), ends: day(100) });
    expect(await value()).toBe(40);
    await setLevel('kind', 'school', 30, { starts: day(-5), ends: day(4) });
    expect(await value()).toBe(30);
  });

  it('only owners, with a reason, the right matches; every change audited (AL-16)', async () => {
    await expect(setLevel('kind', 'school', 30, { who: ADMIN })).rejects.toThrow(/only an owner/);
    await expect(setLevel('kind', 'family', 30)).rejects.toThrow(/schools and clubs/);
    await expect(setLevel('school_type', 'q9', 30)).rejects.toThrow(/school type/);
    await expect(setLevel('package', 'nope', 30)).rejects.toThrow(/no such package/);
    await expect(setLevel('organisation', null, 30)).rejects.toThrow(/end date/);
    await expect(
      setLevel('kind', 'school', 30, { limit: 'ai_helper.questions_per_person_day' })
    ).rejects.toThrow(/not an allowance/);
    await expect(
      t.as(ADMIN, `select public.set_organisation_school_facts($1, true, 'Vhembe', 'From EMIS')`, [
        org
      ])
    ).rejects.toThrow(/only an owner/);
    const id = await setLevel('kind', 'school', 30);
    const again = await setLevel('kind', 'school', 32);
    expect(again).toBe(id);
    const list = await t.as<{ value: number; in_force: boolean }>(
      ROOT,
      `select value, in_force from public.allowance_values_list()`
    );
    expect(list).toEqual([{ value: 32, in_force: true }]);
    await expect(t.as(ADMIN, `select * from public.allowance_values_list()`)).rejects.toThrow(
      /only an owner/
    );
    await t.as(ROOT, `select public.clear_allowance_value($1, 'The trial term is over')`, [id]);
    expect(await value()).toBe(40);
    const audit = await t.owner<{ before: unknown; after: unknown }>(
      `select before, after from public.audit_log where action = 'allowances.value' order by at`
    );
    expect(audit).toHaveLength(3);
    expect(audit[1]?.before).toMatchObject({ value: 30 });
    expect(audit[2]?.after).toBeNull();
  });

  it('other limits keep narrowing level by level (MOD-24)', async () => {
    await t
      .as(
        ROOT,
        `select public.set_module_limit('ai_helper.questions_per_person_day', 'organisation', null, $1, null, null, 50, 'Try a looser value')`,
        [org]
      )
      .catch(() => undefined);
    expect(await value('ai_helper.questions_per_person_day')).toBe(20);
  });
});
