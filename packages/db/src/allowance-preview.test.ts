// Allowances AL-d1 (migration 0554; docs/specs/allowances.md AL-12, AL-13): what the back office's
// allowances screen shows before a value is saved: the schools and clubs a level reaches, who is
// already over the new value, and what is set there now. Owners only; nothing is changed.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const OTHER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;
let org: string;
let other: string;
let cls: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Preview {
  organisations: number;
  over: number;
  over_list: { id: string; name: string; used: number }[];
  set_now: number | null;
  platform: number;
}
const preview = (
  limit: string,
  level: string,
  place: string | null,
  value: number | null,
  where: string | null = null,
  who = ROOT
) =>
  one(
    t.as<{ p: Preview }>(who, `select public.allowance_value_preview($1, $2, $3, $4, $5) as p`, [
      limit,
      level,
      place,
      where,
      value
    ])
  ).then((r) => r.p);
const school = async (
  admin: string,
  name: string,
  province: string,
  quintile: number,
  emis: string
) => {
  const { id } = await one(
    t.as<{ id: string }>(
      admin,
      `select public.register_organisation('school', $1, $2, $3, null) as id`,
      [name, province, emis]
    )
  );
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [id]);
  await t.owner(`update public.organisations set quintile = $2 where id = $1`, [id, quintile]);
  return id;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, OTHER]) await t.as(u, `select public.touch_adult()`);
  org = await school(ADMIN, 'Sizwe Primary', 'Limpopo', 2, '500123456');
  other = await school(OTHER, 'Hill Primary', 'Gauteng', 5, '700123456');
  await t.as(ADMIN, `select public.set_organisation_district($1, 'Vhembe')`, [org]);
  ({ id: cls } = await one(
    t.as<{ id: string }>(ADMIN, `select public.create_class($1, 'Grade 4A', '3-4', 'en') as id`, [
      org
    ])
  ));
  await t.as(ADMIN, `select public.create_class($1, 'Grade 5A', '5-6', 'en')`, [org]);
});

describe('allowance preview (AL-d1)', () => {
  it('counts the schools a level reaches', async () => {
    const L = 'accounts.grades_per_organisation';
    expect((await preview(L, 'school_type', 'no_fee', 3)).organisations).toBe(1);
    expect((await preview(L, 'school_type', 'fee_paying', 3)).organisations).toBe(1);
    expect((await preview(L, 'quintile', '2', 3)).organisations).toBe(1);
    expect((await preview(L, 'quintile', '4', 3)).organisations).toBe(0);
    expect((await preview(L, 'province', 'limpopo', 3)).organisations).toBe(1);
    expect((await preview(L, 'district', 'Limpopo/vhembe', 3)).organisations).toBe(1);
    expect((await preview(L, 'district', 'Gauteng/Vhembe', 3)).organisations).toBe(0);
    expect((await preview(L, 'organisation', null, 3, other)).organisations).toBe(1);
  });

  it('names who already uses more than the new value (AL-13)', async () => {
    const p = await preview('accounts.grades_per_organisation', 'province', 'Limpopo', 1);
    expect(p.over).toBe(1);
    expect(p.over_list).toEqual([{ id: org, name: 'Sizwe Primary', used: 2 }]);
    expect((await preview('accounts.grades_per_organisation', 'province', 'Limpopo', 2)).over).toBe(
      0
    );
    // The class's admin is its teacher: one teacher, two classes.
    expect(
      (await preview('accounts.classes_per_teacher', 'organisation', null, 1, org)).over_list
    ).toEqual([{ id: org, name: 'Sizwe Primary', used: 2 }]);
    expect(
      (await preview('accounts.teachers_per_organisation', 'organisation', null, 1, org)).over
    ).toBe(0);
    expect(cls).toBeTruthy();
  });

  it('gives the value set there now and the platform’s value', async () => {
    const L = 'accounts.learners_per_class';
    expect(await preview(L, 'quintile', '2', 60)).toMatchObject({ set_now: null, platform: 40 });
    await t.as(
      ROOT,
      `select public.set_allowance_value($1, 'quintile', '2', null, 80, null, null, null, 'No-fee schools get more')`,
      [L]
    );
    expect(await preview(L, 'quintile', '2', 60)).toMatchObject({ set_now: 80, platform: 40 });
  });

  it('is for owners only, and checks what it is given', async () => {
    await expect(
      preview('accounts.learners_per_class', 'province', 'Limpopo', 10, null, ADMIN)
    ).rejects.toThrow(/only an owner/);
    await expect(preview('helper.questions_per_day', 'province', 'Limpopo', 10)).rejects.toThrow(
      /not an allowance/
    );
    await expect(preview('accounts.learners_per_class', 'district', 'Vhembe', 10)).rejects.toThrow(
      /province\/district/
    );
    await expect(preview('accounts.learners_per_class', 'quintile', '7', 10)).rejects.toThrow(
      /quintile/
    );
  });
});
