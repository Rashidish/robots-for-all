// Allowances AL-b1 (migration 0553; docs/specs/allowances.md AL-5 to AL-7): allowance values by
// school type, quintile, province, district and one organisation, with dates and grace; the most
// specific level set wins, inside the bounds, and the organisation can still only narrow.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const SECOND = '00000000-0000-4000-8000-000000000012';
let t: TestDb;
let org: string;
let cls: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const LIMIT = 'accounts.learners_per_class';
const value = async (limit = LIMIT) =>
  Number(
    (
      await one(
        t.owner<{ v: string }>(`select public.module_limit_value($1, $2, 'class', $3) as v`, [
          limit,
          org,
          cls
        ])
      )
    ).v
  );
const day = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const set = (
  level: string,
  place: string | null,
  v: number,
  dates: { starts?: string; ends?: string; grace?: number; org?: string } = {},
  who = ROOT,
  limit = LIMIT
) =>
  one(
    t.as<{ id: string }>(
      who,
      `select public.set_allowance_value($1, $2, $3, $4, $5, $6, $7, $8, 'Pilot term for the district') as id`,
      [
        limit,
        level,
        place,
        dates.org ?? (level === 'organisation' ? org : null),
        v,
        dates.starts ?? null,
        dates.ends ?? null,
        dates.grace ?? null
      ]
    )
  ).then((r) => r.id);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [SECOND]: 'second@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, SECOND]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [org]);
  ({ id: cls } = await one(
    t.as<{ id: string }>(ADMIN, `select public.create_class($1, 'Grade 4A', '3-4', 'en') as id`, [
      org
    ])
  ));
  await t.owner(`update public.organisations set quintile = 2 where id = $1`, [org]);
  await t.as(ADMIN, `select public.set_organisation_district($1, 'Vhembe')`, [org]);
  await t.as(ROOT, `select public.set_allowances_on(true, 'The owner decided this today')`);
});

describe('allowance levels (AL-b1)', () => {
  it('the most specific level set wins, wider or narrower (AL-6, acceptance 4)', async () => {
    expect(await value()).toBe(40);
    await set('school_type', 'no_fee', 50);
    expect(await value()).toBe(50);
    await set('school_type', 'fee_paying', 10);
    expect(await value()).toBe(50);
    await set('quintile', '2', 45);
    expect(await value()).toBe(45);
    await set('province', 'limpopo', 30);
    expect(await value()).toBe(30);
    await set('district', 'Limpopo/vhembe', 70);
    expect(await value()).toBe(70);
    await set('organisation', null, 80, { ends: day(90) });
    expect(await value()).toBe(80);
    // A different district or province does not reach this school.
    await set('district', 'Limpopo/Capricorn', 5);
    expect(await value()).toBe(80);
  });

  it('a set value raises the allowance the database enforces', async () => {
    await set('province', 'Limpopo', 2);
    for (let i = 0; i < 2; i++) {
      const { id } = await one(
        t.owner<{ id: string }>(
          `insert into public.learners (nickname, grade, gender) values ($1, 4, 'female') returning id`,
          [`Learner ${i}`]
        )
      );
      await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
        cls,
        id
      ]);
    }
    const { id } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, grade, gender) values ('Learner x', 4, 'female') returning id`
      )
    );
    await expect(
      t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [cls, id])
    ).rejects.toThrow(/its allowance is 2 learners/);
  });

  it('dates and grace: before the start, and after the end plus grace, the level below applies (AL-7, acceptance 3)', async () => {
    await set('province', 'Limpopo', 30);
    await set('organisation', null, 80, { starts: day(1), ends: day(30) });
    expect(await value()).toBe(30);
    await set('organisation', null, 80, { starts: day(-60), ends: day(-10), grace: 30 });
    expect(await value()).toBe(80);
    await set('organisation', null, 80, { starts: day(-60), ends: day(-10), grace: 5 });
    expect(await value()).toBe(30);
    await set('organisation', null, 80, { ends: day(-1), grace: 0 });
    expect(await value()).toBe(30);
    await set('organisation', null, 80, { ends: day(0), grace: 0 });
    expect(await value()).toBe(80);
  });

  it('inside the bounds, and the organisation still only narrows (acceptance 5)', async () => {
    await expect(set('province', 'Limpopo', 1001)).rejects.toThrow(/from 1 to 1000/);
    await expect(set('province', 'Limpopo', 0)).rejects.toThrow(/from 1 to 1000/);
    await set('organisation', null, 80, { ends: day(30) });
    await t.as(
      ADMIN,
      `select public.set_module_limit($1, 'unit', null, $2, 'class', $3, 3, 'Small room this term')`,
      [LIMIT, org, cls]
    );
    expect(await value()).toBe(3);
  });

  it('with allowances off, or for other limits, nothing changes (acceptance 7)', async () => {
    await set('province', 'Limpopo', 70);
    await t.as(ROOT, `select public.set_allowances_on(false, 'The owner decided this today')`);
    expect(await value()).toBe(40);
    expect(
      Number(
        (
          await one(
            t.owner<{ v: string }>(
              `select public.module_limit_value('ai_helper.questions_per_person_day', $1) as v`,
              [org]
            )
          )
        ).v
      )
    ).toBeGreaterThan(0);
  });

  it('families and personal learners have no allowance, so no exception either (AL-3)', async () => {
    const { id: famClass } = await one(
      t.as<{ id: string }>(SECOND, `select public.create_family_group() as id`)
    );
    const { org: fam } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.classes where id = $1`, [
        famClass
      ])
    );
    await expect(set('organisation', null, 80, { ends: day(30), org: fam })).rejects.toThrow(
      /school or club/
    );
    await expect(set('organisation', null, 80)).rejects.toThrow(/end date/);
  });

  it('only an owner sets or clears a value, with a reason, in the audit log (AL-16)', async () => {
    await expect(set('province', 'Limpopo', 30, {}, ADMIN)).rejects.toThrow(/only an owner/);
    await expect(set('town', 'Limpopo', 30)).rejects.toThrow(/choose school type/);
    await expect(set('quintile', '6', 30)).rejects.toThrow(/quintile is 1 to 5/);
    await expect(set('district', 'Vhembe', 30)).rejects.toThrow(/province\/district/);
    await expect(
      set('province', 'Limpopo', 30, {}, ROOT, 'ai_helper.questions_per_person_day')
    ).rejects.toThrow(/not an allowance/);
    const id = await set('province', 'Limpopo', 30);
    await set('province', 'Limpopo', 35);
    const listed = await t.as<{ value: string }>(
      ROOT,
      `select value from public.allowance_values_list()`
    );
    expect(listed.map((r) => Number(r.value))).toEqual([35]);
    expect(id).toBeTruthy();
    const [row] = await t.as<{ id: string }>(ROOT, `select id from public.allowance_values_list()`);
    await t.as(ROOT, `select public.clear_allowance_value($1, 'The pilot term is over')`, [
      row?.id
    ]);
    expect(await value()).toBe(40);
    const audit = await t.owner<{ before: unknown; after: unknown }>(
      `select before, after from public.audit_log where action = 'allowances.value' order by id`
    );
    expect(audit).toHaveLength(3);
    expect(audit[2]?.after).toBeNull();
    await expect(t.as(ADMIN, `select * from public.allowance_values_list()`)).rejects.toThrow(
      /only an owner/
    );
    await expect(
      t.as(SECOND, `select public.set_organisation_district($1, 'Capricorn')`, [org])
    ).rejects.toThrow(/admin/);
  });
});
