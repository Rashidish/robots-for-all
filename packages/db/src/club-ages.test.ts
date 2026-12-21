// Clubs by age range (migration 0314, learn your way LW-19): a club leader sets the ages a group is
// for instead of a grade band; school classes keep grade bands.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let cls: string;
let club: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

const ages = (cls: string) =>
  one(
    t.as<{ age_from: number | null; age_to: number | null; grade_band: string }>(
      TEACHER,
      `select age_from, age_to, grade_band from public.classes where id = $1`,
      [cls]
    )
  );

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [TEACHER, OTHER_TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  );
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5B', '5-6', 'en') as id`, [
      org
    ])
  ));
  const { id: clubOrg } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('club', 'Robot Club', null, null, null, false) as id`
    )
  );
  ({ id: club } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.create_class($1, 'Saturday club', 'mixed', 'en') as id`,
      [clubOrg]
    )
  ));
});

describe('clubs by age range (migration 0314)', () => {
  it('a club leader sets the ages; the band becomes mixed; nulls clear them', async () => {
    await t.as(TEACHER, `select public.set_class_ages($1, 9, 12)`, [club]);
    expect(await ages(club)).toEqual({ age_from: 9, age_to: 12, grade_band: 'mixed' });
    await t.as(TEACHER, `select public.set_class_ages($1, null, null)`, [club]);
    expect(await ages(club)).toMatchObject({ age_from: null, age_to: null });
  });

  it('school classes keep grades; only the leader; sensible ages only', async () => {
    await expect(t.as(TEACHER, `select public.set_class_ages($1, 9, 12)`, [cls])).rejects.toThrow(
      /follow grades/
    );
    await expect(
      t.as(OTHER_TEACHER, `select public.set_class_ages($1, 9, 12)`, [club])
    ).rejects.toThrow(/leader/);
    await expect(t.as(TEACHER, `select public.set_class_ages($1, 12, 9)`, [club])).rejects.toThrow(
      /check/
    );
    await expect(t.as(TEACHER, `select public.set_class_ages($1, 2, 9)`, [club])).rejects.toThrow(
      /check/
    );
  });
});
